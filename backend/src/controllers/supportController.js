const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const prisma = require('../config/prisma');
const { audit, notify } = require('../utils/moduleEvents');
const { visibleToSeller } = require('../utils/orderStatus');
const { privateUploadDirectory } = require('../middleware/upload');

const ticketStatuses = ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'];
const priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const ticketTransitions = {
  OPEN: ['IN_PROGRESS', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'WAITING_FOR_BUYER', 'RESOLVED', 'CLOSED'],
  WAITING_FOR_BUYER: ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['OPEN', 'CLOSED'],
  CLOSED: [],
};

async function getSellerIds(userId) {
  const [account, memberships] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { isSeller: true, sellerProfile: { select: { userId: true } } },
    }),
    prisma.sellerStaffMembership.findMany({ where: { staffId: userId, active: true }, select: { sellerId: true } }),
  ]);
  const ownerIds = account?.isSeller && account.sellerProfile ? [userId] : [];
  return [...new Set([...ownerIds, ...memberships.map((membership) => membership.sellerId)])];
}

async function isCurrentSellerOwner(userId) {
  const account = await prisma.user.findUnique({
    where: { id: userId },
    select: { isSeller: true, sellerProfile: { select: { userId: true } } },
  });
  return Boolean(account?.isSeller && account.sellerProfile);
}

async function requireTicketAccess(req, res, next) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: req.params.id } });
  if (!ticket) return res.status(404).json({ error: 'Support ticket not found' });
  if (ticket.buyerId === req.user.id) {
    req.supportTicketAccess = { ticket, isSeller: false };
    return next();
  }
  const account = ticket.sellerId === req.user.id ? await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { isSeller: true, sellerProfile: { select: { userId: true } } },
  }) : null;
  const isOwner = Boolean(account?.isSeller && account.sellerProfile);
  const membership = isOwner ? null : await prisma.sellerStaffMembership.findFirst({
    where: { sellerId: ticket.sellerId, staffId: req.user.id, active: true },
    select: { id: true },
  });
  if (!isOwner && (!membership || ticket.assignedToId !== req.user.id)) {
    return res.status(404).json({ error: 'Support ticket not found' });
  }
  req.supportTicketAccess = { ticket, isSeller: true, isOwner };
  return next();
}

async function listMyTickets(req, res) {
  const tickets = await prisma.supportTicket.findMany({
    where: { buyerId: req.user.id },
    include: { seller: { select: { id: true, fullName: true, sellerProfile: { select: { storeName: true } } } }, order: { select: { id: true } }, product: { select: { id: true, title: true } } },
    orderBy: { lastActivityAt: 'desc' },
  });
  res.json({ tickets: await withUnreadCounts(tickets, req.user.id) });
}

async function listSellerTickets(req, res) {
  const scope = await getSellerTicketScope(req.user.id);
  if (!scope) return res.status(403).json({ error: 'Seller profile or active staff membership required' });
  const tickets = await prisma.supportTicket.findMany({
    where: scope.where,
    include: {
      buyer: { select: { id: true, fullName: true, email: true } },
      seller: { select: { id: true, fullName: true } },
      order: { select: { id: true } },
      product: { select: { id: true, title: true } },
      messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, createdAt: true } },
    },
    orderBy: { lastActivityAt: 'desc' },
    take: 200,
  });
  const groupedCounts = await prisma.supportTicket.groupBy({
    by: ['status'],
    where: scope.where,
    _count: { _all: true },
  });
  const counts = groupedCounts.reduce((result, entry) => {
    result.all += entry._count._all;
    const key = entry.status.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(result, key)) result[key] += entry._count._all;
    return result;
  }, emptyTicketCounts());
  res.json({ tickets: await withUnreadCounts(tickets, req.user.id), counts, scope: scope.label });
}

async function getSellerTicketScope(userId) {
  const [account, memberships] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { isSeller: true, sellerProfile: { select: { userId: true } } },
    }),
    prisma.sellerStaffMembership.findMany({ where: { staffId: userId, active: true }, select: { sellerId: true } }),
  ]);
  const ownerIds = account?.isSeller && account.sellerProfile ? [userId] : [];
  const staffSellerIds = [...new Set(memberships.map((membership) => membership.sellerId))];
  const clauses = [];
  if (ownerIds.length) clauses.push({ sellerId: { in: ownerIds } });
  if (staffSellerIds.length) {
    clauses.push({ sellerId: { in: staffSellerIds }, assignedToId: userId });
  }
  if (!clauses.length) return null;
  return {
    where: { OR: clauses },
    label: ownerIds.length && staffSellerIds.length ? 'mixed' : ownerIds.length ? 'owner' : 'assigned',
  };
}

async function createTicket(req, res) {
  const { sellerId, orderId, productId, subject, body } = req.body;
  if (typeof sellerId !== 'string' || typeof subject !== 'string' || !subject.trim() || subject.trim().length > 160) {
    return res.status(400).json({ error: 'Choose a seller and enter a subject of up to 160 characters' });
  }
  if (typeof body !== 'string' || !body.trim() || body.trim().length > 5000) {
    return res.status(400).json({ error: 'Message is required and must be 5,000 characters or fewer' });
  }
  if ((orderId != null && typeof orderId !== 'string') || (productId != null && typeof productId !== 'string')) {
    return res.status(400).json({ error: 'Order and product references must be valid identifiers' });
  }
  const seller = await prisma.sellerProfile.findUnique({ where: { userId: sellerId }, select: { userId: true } });
  if (!seller) return res.status(404).json({ error: 'Seller not found' });

  if (productId) {
    const product = await prisma.product.findFirst({ where: { id: productId, sellerId }, select: { id: true } });
    if (!product) return res.status(400).json({ error: 'Product does not belong to this seller' });
  }
  if (orderId) {
    const orderItem = await prisma.orderItem.findFirst({
      where: { orderId, sellerId, order: { buyerId: req.user.id, ...visibleToSeller } },
      select: { id: true, productId: true },
    });
    if (!orderItem) return res.status(400).json({ error: 'Order is not available for this seller and buyer' });
    if (productId && orderItem.productId !== productId) {
      const matchingItem = await prisma.orderItem.findFirst({ where: { orderId, sellerId, productId }, select: { id: true } });
      if (!matchingItem) return res.status(400).json({ error: 'Product is not part of this order' });
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const ticket = await tx.supportTicket.create({
      data: {
        buyerId: req.user.id,
        sellerId,
        orderId: orderId || null,
        productId: productId || null,
        subject: subject.trim(),
        buyerLastReadAt: new Date(),
      },
    });
    await tx.supportMessage.create({ data: { ticketId: ticket.id, senderId: req.user.id, body: body.trim() } });
    await tx.supportTicketRead.create({ data: { ticketId: ticket.id, userId: req.user.id } });
    await audit(tx, req.user.id, 'SUPPORT_TICKET', ticket.id, 'CREATED', null, 'OPEN');
    await notify(tx, sellerId, 'SUPPORT_TICKET_CREATED', 'New customer support ticket', subject.trim(), 'supportTicket', ticket.id);
    return ticket;
  });
  res.status(201).json({ ticket: created });
}

async function getTicket(req, res) {
  const { ticket, isSeller, isOwner } = req.supportTicketAccess;
  const readAt = new Date();
  const loaded = await prisma.$transaction(async (tx) => {
    await tx.supportTicketRead.upsert({
      where: { ticketId_userId: { ticketId: ticket.id, userId: req.user.id } },
      create: { ticketId: ticket.id, userId: req.user.id, readAt },
      update: { readAt },
    });
    await tx.supportTicket.update({
      where: { id: ticket.id },
      data: isSeller ? { sellerLastReadAt: readAt } : { buyerLastReadAt: readAt },
    });
    return tx.supportTicket.findUnique({
      where: { id: ticket.id },
      include: {
        buyer: { select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true } },
        seller: { select: { id: true, fullName: true, sellerProfile: { select: { storeName: true } } } },
        order: {
          select: {
            id: true,
            status: true,
            createdAt: true,
            items: {
              ...(isSeller ? { where: { sellerId: ticket.sellerId } } : {}),
              include: { product: { select: { id: true, title: true } } },
            },
          },
        },
        product: { select: { id: true, title: true, images: true } },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, fullName: true } },
            attachments: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true } },
          },
        },
        attachments: { where: { messageId: null }, select: { id: true, fileName: true, mimeType: true, sizeBytes: true, uploadedById: true, createdAt: true } },
        ...(isSeller ? { notes: { orderBy: { createdAt: 'asc' }, include: { author: { select: { id: true, fullName: true } } } } } : {}),
        warrantyClaim: { select: { id: true, status: true, resolution: true, problem: true } },
        refundRequest: { select: { id: true, status: true, requestedAmountMinor: true, approvedAmountMinor: true } },
      },
    });
  });
  res.json({ ticket: loaded, permissions: { canAssign: isOwner } });
}

async function sendMessage(req, res) {
  const { ticket, isSeller } = req.supportTicketAccess;
  const { body } = req.body;
  if (typeof body !== 'string' || !body.trim() || body.trim().length > 5000) {
    return res.status(400).json({ error: 'Message is required and must be 5,000 characters or fewer' });
  }
  if (ticket.status === 'CLOSED') return res.status(409).json({ error: 'Closed tickets cannot receive messages' });
  const nextStatus = ticket.status === 'RESOLVED' ? 'OPEN' : ticket.status;
  const created = await prisma.$transaction(async (tx) => {
    const changed = await tx.supportTicket.updateMany({
      where: { id: ticket.id, status: ticket.status },
      data: {
        status: nextStatus,
        lastActivityAt: new Date(),
        ...(isSeller ? { sellerLastReadAt: new Date() } : { buyerLastReadAt: new Date() }),
      },
    });
    if (!changed.count) {
      const error = new Error('Ticket status changed. Reload the conversation and try again.');
      error.status = 409;
      throw error;
    }
    const message = await tx.supportMessage.create({
      data: { ticketId: ticket.id, senderId: req.user.id, body: body.trim() },
      include: { sender: { select: { id: true, fullName: true } } },
    });
    await tx.supportTicketRead.upsert({
      where: { ticketId_userId: { ticketId: ticket.id, userId: req.user.id } },
      create: { ticketId: ticket.id, userId: req.user.id },
      update: { readAt: new Date() },
    });
    if (nextStatus !== ticket.status) {
      await audit(tx, req.user.id, 'SUPPORT_TICKET', ticket.id, `REOPENED_BY_${isSeller ? 'SELLER' : 'BUYER'}_MESSAGE`, ticket.status, nextStatus);
      if (isSeller) {
        await notify(tx, ticket.buyerId, 'NEW_SELLER_MESSAGE', 'New seller message', 'There is a new message in your support conversation.', 'supportTicket', ticket.id);
      } else {
        await notifySellerTicketParticipants(tx, ticket, 'CUSTOMER_REPLIED', 'Customer replied', 'A customer replied to a resolved support ticket.');
      }
    } else {
      if (isSeller) {
        await notify(tx, ticket.buyerId, 'NEW_SELLER_MESSAGE', 'New seller message', 'There is a new message in your support conversation.', 'supportTicket', ticket.id);
      } else {
        await notifySellerTicketParticipants(tx, ticket, 'CUSTOMER_REPLIED', 'Customer replied', 'There is a new message in your support conversation.');
      }
    }
    return message;
  });
  res.status(201).json({ message: created });
}

async function notifySellerTicketParticipants(tx, ticket, type, title, body) {
  const recipientIds = [...new Set([ticket.sellerId, ticket.assignedToId].filter(Boolean))];
  for (const recipientId of recipientIds) {
    await notify(tx, recipientId, type, title, body, 'supportTicket', ticket.id);
  }
}

async function updateTicket(req, res) {
  const { ticket, isSeller, isOwner } = req.supportTicketAccess;
  if (!isSeller) return res.status(403).json({ error: 'Only the seller or assigned staff can manage this ticket' });
  const { status, priority, assignedToId } = req.body;
  if (assignedToId !== undefined && !isOwner) {
    return res.status(403).json({ error: 'Only the seller account owner can assign tickets' });
  }
  if (!ticketTransitions[ticket.status]) return res.status(409).json({ error: 'Ticket is in an invalid status' });
  if (status !== undefined && !ticketStatuses.includes(status)) return res.status(400).json({ error: 'Invalid ticket status' });
  if (status && status !== ticket.status && !ticketTransitions[ticket.status].includes(status)) {
    return res.status(409).json({ error: `Cannot change a ${ticket.status.toLowerCase().replace(/_/g, ' ')} ticket to ${status.toLowerCase().replace(/_/g, ' ')}` });
  }
  if (priority !== undefined && !priorities.includes(priority)) return res.status(400).json({ error: 'Invalid ticket priority' });
  if (assignedToId !== undefined && assignedToId !== null) {
    const sellerIds = await getSellerIds(assignedToId);
    const isOwner = assignedToId === ticket.sellerId && await isCurrentSellerOwner(assignedToId);
    const isMember = await prisma.sellerStaffMembership.findFirst({
      where: { sellerId: ticket.sellerId, staffId: assignedToId, active: true },
      select: { id: true },
    });
    if (!isOwner && !isMember) return res.status(400).json({ error: 'Assignee is not authorized for this seller' });
    if (sellerIds.length === 0 && !isOwner) return res.status(400).json({ error: 'Assignee must have an active seller membership' });
  }

  const updated = await prisma.$transaction(async (tx) => {
    const data = {
      ...(status !== undefined ? { status } : {}),
      ...(priority !== undefined ? { priority } : {}),
      ...(assignedToId !== undefined ? { assignedToId } : {}),
      lastActivityAt: new Date(),
    };
    const changed = await tx.supportTicket.updateMany({
      where: { id: ticket.id, sellerId: ticket.sellerId, status: ticket.status },
      data,
    });
    if (!changed.count) {
      const error = new Error('Ticket changed. Reload it and try again.');
      error.status = 409;
      throw error;
    }
    if (assignedToId !== undefined && assignedToId !== ticket.assignedToId) {
      await tx.supportAssignment.create({
        data: { ticketId: ticket.id, assignedById: req.user.id, assignedToId },
      });
      if (assignedToId) {
        await notify(tx, assignedToId, 'SUPPORT_TICKET_ASSIGNED', 'Support ticket assigned', `You were assigned "${ticket.subject}".`, 'supportTicket', ticket.id);
      }
    }
    if (status && status !== ticket.status) {
      await audit(tx, req.user.id, 'SUPPORT_TICKET', ticket.id, 'STATUS_CHANGED', ticket.status, status);
      if (status === 'RESOLVED' || status === 'CLOSED') {
        await notify(tx, ticket.buyerId, 'TICKET_RESOLVED', 'Support ticket updated', `Your ticket is ${status.toLowerCase()}.`, 'supportTicket', ticket.id);
      }
    }
    return tx.supportTicket.findUnique({ where: { id: ticket.id } });
  });
  res.json({ ticket: updated });
}

async function addNote(req, res) {
  const { ticket, isSeller } = req.supportTicketAccess;
  if (!isSeller) return res.status(403).json({ error: 'Internal notes are only available to seller staff' });
  const { body } = req.body;
  if (typeof body !== 'string' || !body.trim() || body.trim().length > 5000) {
    return res.status(400).json({ error: 'Internal note is required and must be 5,000 characters or fewer' });
  }
  const note = await prisma.$transaction(async (tx) => {
    const created = await tx.supportNote.create({ data: { ticketId: ticket.id, authorId: req.user.id, body: body.trim() } });
    await tx.supportTicket.update({ where: { id: ticket.id }, data: { lastActivityAt: new Date() } });
    await audit(tx, req.user.id, 'SUPPORT_TICKET', ticket.id, 'INTERNAL_NOTE_ADDED', ticket.status, ticket.status);
    return created;
  });
  res.status(201).json({ note });
}

// Anyone can become a seller and add any account as staff, so sellers only see the email they typed, never the name.
async function listStaff(req, res) {
  const sellerIds = await getSellerIds(req.user.id);
  if (!sellerIds.length) return res.status(403).json({ error: 'Seller profile or active staff membership required' });
  const memberships = await prisma.sellerStaffMembership.findMany({
    where: { sellerId: { in: sellerIds }, active: true },
    include: { staff: { select: { id: true, email: true } }, seller: { select: { id: true, fullName: true } } },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ sellers: sellerIds, staff: memberships });
}

async function addStaff(req, res) {
  const { email } = req.body;
  if (typeof email !== 'string' || !email.trim()) return res.status(400).json({ error: 'Staff email is required' });
  if (!await isCurrentSellerOwner(req.user.id)) {
    return res.status(403).json({ error: 'Only an active seller account owner can manage staff' });
  }
  const staff = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true } });
  if (!staff) return res.status(404).json({ error: 'User account not found. Staff must have a ShopWithMe account first.' });
  if (staff.id === req.user.id) return res.status(400).json({ error: 'The seller owner is already authorized' });
  const membership = await prisma.sellerStaffMembership.upsert({
    where: { sellerId_staffId: { sellerId: req.user.id, staffId: staff.id } },
    create: { sellerId: req.user.id, staffId: staff.id },
    update: { active: true },
    include: { staff: { select: { id: true, email: true } } },
  });
  res.status(201).json({ membership });
}

async function removeStaff(req, res) {
  if (!await isCurrentSellerOwner(req.user.id)) {
    return res.status(403).json({ error: 'Only an active seller account owner can manage staff' });
  }
  const removed = await prisma.$transaction(async (tx) => {
    const membership = await tx.sellerStaffMembership.updateMany({
      where: { sellerId: req.user.id, staffId: req.params.staffId, active: true },
      data: { active: false },
    });
    if (!membership.count) return false;
    const assignedTickets = await tx.supportTicket.findMany({
      where: { sellerId: req.user.id, assignedToId: req.params.staffId },
      select: { id: true },
    });
    await tx.supportTicket.updateMany({
      where: { sellerId: req.user.id, assignedToId: req.params.staffId },
      data: { assignedToId: null },
    });
    for (const ticket of assignedTickets) {
      await tx.supportAssignment.create({
        data: { ticketId: ticket.id, assignedById: req.user.id, assignedToId: null },
      });
    }
    return true;
  });
  if (!removed) return res.status(404).json({ error: 'Active staff membership not found' });
  res.status(204).send();
}

async function uploadAttachments(req, res) {
  const { ticket } = req.supportTicketAccess;
  if (ticket.status === 'CLOSED') return res.status(409).json({ error: 'Closed tickets cannot receive attachments' });
  if (!req.files?.length) return res.status(400).json({ error: 'Choose at least one attachment' });
  const invalidFile = req.files.find((file) => !matchesSignature(file.buffer, file.mimetype));
  if (invalidFile) return res.status(400).json({ error: `${invalidFile.originalname} does not match an allowed file type` });
  await fs.promises.mkdir(privateUploadDirectory, { recursive: true });

  const saved = [];
  try {
    for (const file of req.files) {
      const storageKey = `${crypto.randomUUID()}.${extensionFor(file.mimetype)}`;
      const storagePath = path.join(privateUploadDirectory, storageKey);
      await fs.promises.writeFile(storagePath, file.buffer, { flag: 'wx' });
      saved.push({ storageKey, storagePath, file });
    }
    const attachments = await prisma.$transaction(async (tx) => {
      const records = [];
      for (const stored of saved) {
        records.push(await tx.supportAttachment.create({
          data: {
            ticketId: ticket.id,
            uploadedById: req.user.id,
            storageKey: stored.storageKey,
            fileName: sanitizeFilename(stored.file.originalname),
            mimeType: stored.file.mimetype,
            sizeBytes: stored.file.size,
          },
          select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
        }));
      }
      await tx.supportTicket.update({ where: { id: ticket.id }, data: { lastActivityAt: new Date() } });
      return records;
    });
    res.status(201).json({ attachments });
  } catch (error) {
    await Promise.all(saved.map((stored) => fs.promises.unlink(stored.storagePath).catch((unlinkError) => {
      if (unlinkError.code !== 'ENOENT') throw unlinkError;
    })));
    throw error;
  }
}

async function downloadAttachment(req, res) {
  const attachment = await prisma.supportAttachment.findFirst({
    where: { id: req.params.attachmentId, ticketId: req.supportTicketAccess.ticket.id },
    select: { storageKey: true, fileName: true, mimeType: true },
  });
  if (!attachment) return res.status(404).json({ error: 'Attachment not found' });
  const filePath = path.join(privateUploadDirectory, attachment.storageKey);
  res.setHeader('Content-Type', attachment.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(filePath, (error) => {
    if (error && !res.headersSent) res.status(error.statusCode || 404).json({ error: 'Attachment could not be retrieved' });
  });
}

async function listNotifications(req, res) {
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { recipientId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.notification.count({ where: { recipientId: req.user.id, readAt: null } }),
  ]);
  res.json({ notifications, unreadCount });
}

async function markNotificationRead(req, res) {
  const result = await prisma.notification.updateMany({
    where: { id: req.params.id, recipientId: req.user.id, readAt: null },
    data: { readAt: new Date() },
  });
  if (!result.count) {
    const notification = await prisma.notification.findFirst({ where: { id: req.params.id, recipientId: req.user.id } });
    if (!notification) return res.status(404).json({ error: 'Notification not found' });
    return res.json({ notification });
  }
  const notification = await prisma.notification.findUnique({ where: { id: req.params.id } });
  res.json({ notification });
}

async function markAllNotificationsRead(req, res) {
  const result = await prisma.notification.updateMany({
    where: { recipientId: req.user.id, readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ updated: result.count });
}

async function withUnreadCounts(tickets, userId) {
  return Promise.all(tickets.map(async (ticket) => {
    const read = await prisma.supportTicketRead.findUnique({
      where: { ticketId_userId: { ticketId: ticket.id, userId } },
      select: { readAt: true },
    });
    const unreadCount = await prisma.supportMessage.count({
      where: {
        ticketId: ticket.id,
        senderId: { not: userId },
        ...(read ? { createdAt: { gt: read.readAt } } : {}),
      },
    });
    return { ...ticket, unreadCount };
  }));
}

function emptyTicketCounts() {
  return { all: 0, open: 0, in_progress: 0, waiting_for_buyer: 0, resolved: 0, closed: 0 };
}

function matchesSignature(buffer, mimeType) {
  if (mimeType === 'image/jpeg') return buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mimeType === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mimeType === 'image/webp') return buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (mimeType === 'application/pdf') return buffer.toString('ascii', 0, 5) === '%PDF-';
  return false;
}

function extensionFor(mimeType) {
  return { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[mimeType];
}

function sanitizeFilename(name) {
  const base = path.basename(String(name).replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (base || 'attachment').slice(0, 180);
}

module.exports = {
  ticketTransitions,
  requireTicketAccess,
  listMyTickets,
  listSellerTickets,
  createTicket,
  getTicket,
  sendMessage,
  updateTicket,
  addNote,
  listStaff,
  addStaff,
  removeStaff,
  uploadAttachments,
  downloadAttachment,
  getSellerTicketScope,
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
