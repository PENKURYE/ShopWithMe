async function notify(tx, recipientId, type, title, body, resourceType, resourceId) {
  return tx.notification.create({
    data: { recipientId, type, title, body, resourceType, resourceId },
  });
}

async function audit(tx, actorId, entityType, entityId, action, fromStatus, toStatus, details) {
  return tx.auditEvent.create({
    data: {
      actorId: actorId || null,
      entityType,
      entityId,
      action,
      fromStatus: fromStatus || null,
      toStatus: toStatus || null,
      details: details || null,
    },
  });
}

module.exports = { notify, audit };
