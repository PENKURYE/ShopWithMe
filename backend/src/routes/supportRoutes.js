const router = require('express').Router();
const supportUpload = require('../middleware/supportUpload');
const {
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
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} = require('../controllers/supportController');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../middleware/asyncHandler');

router.use(requireAuth);
router.get('/mine', asyncHandler(listMyTickets));
router.post('/tickets', asyncHandler(createTicket));
router.get('/tickets/:id', asyncHandler(requireTicketAccess), asyncHandler(getTicket));
router.post('/tickets/:id/messages', asyncHandler(requireTicketAccess), asyncHandler(sendMessage));
router.post('/tickets/:id/attachments', asyncHandler(requireTicketAccess), supportUpload.array('files', 5), asyncHandler(uploadAttachments));
router.get('/tickets/:id/attachments/:attachmentId', asyncHandler(requireTicketAccess), asyncHandler(downloadAttachment));
router.get('/seller', asyncHandler(listSellerTickets));
router.patch('/seller/:id', asyncHandler(requireTicketAccess), asyncHandler(updateTicket));
router.post('/seller/:id/notes', asyncHandler(requireTicketAccess), asyncHandler(addNote));
router.get('/seller/staff', asyncHandler(listStaff));
router.post('/seller/staff', asyncHandler(addStaff));
router.delete('/seller/staff/:staffId', asyncHandler(removeStaff));
router.get('/notifications', asyncHandler(listNotifications));
router.patch('/notifications/read-all', asyncHandler(markAllNotificationsRead));
router.patch('/notifications/:id/read', asyncHandler(markNotificationRead));

module.exports = router;
