// What the buyer sees of an order's past, built from audit events that are already written when it changes.
// Only the kind, time, party and items leave here: no actor ids or details.
const ORDER_EVENTS = { PAID: 'PAID', EXPIRED: 'EXPIRED', CANCELLED_UNPAID: 'CANCELLED' };
const MERGE_MS = 5000; // one change to several items writes several events a few ms apart

function orderHistory(order, events) {
  const itemIds = new Set(order.items.map((item) => item.id));
  const by = (actorId) => (!actorId ? 'system' : actorId === order.buyerId ? 'you' : 'seller');
  // Sellers never act on an unpaid order, so anyone else closing it is the shop owner (adminController solvePayment).
  const orderBy = (actorId) => (actorId && actorId === order.buyerId ? 'you' : 'system');
  const rows = [];
  for (const e of events) {
    if (e.entityType === 'ORDER' && e.entityId === order.id && ORDER_EVENTS[e.action]) {
      rows.push({ at: e.createdAt, event: ORDER_EVENTS[e.action], by: orderBy(e.actorId), itemIds: [] });
    } else if (e.entityType === 'ORDER_ITEM' && itemIds.has(e.entityId) && e.action === 'STATUS_CHANGED' && e.toStatus) {
      rows.push({ at: e.createdAt, event: e.toStatus, by: by(e.actorId), itemIds: [e.entityId] });
    }
  }
  rows.sort((a, b) => a.at - b.at);

  const history = [{ at: order.createdAt, event: 'PLACED', by: 'you', itemIds: [] }];
  for (const row of rows) {
    const last = history[history.length - 1];
    if (last.event === row.event && last.by === row.by && row.at - last.at < MERGE_MS && row.itemIds.length && last.itemIds.length) {
      last.itemIds.push(...row.itemIds.filter((id) => !last.itemIds.includes(id)));
    } else {
      history.push(row);
    }
  }
  return history;
}

module.exports = { orderHistory };
