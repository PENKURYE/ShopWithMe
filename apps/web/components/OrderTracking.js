// Courier and tracking number of one order item, when the seller gave any.
export default function OrderTracking({ item }) {
  const text = [item.courier, item.trackingNumber].filter(Boolean).join(' · ');
  return text ? <span className="order-tracking">{text}</span> : null;
}
