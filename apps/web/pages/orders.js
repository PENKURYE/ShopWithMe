import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { api } from '../lib/api';

function OrderIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="m4.5 7.8 7.5 4.3 7.5-4.3M12 12v8.5" />
    </svg>
  );
}

const statusClass = {
  PENDING: 'is-pending',
  PAID: 'is-paid',
  SHIPPED: 'is-shipped',
  DELIVERED: 'is-delivered',
  CANCELLED: 'is-cancelled',
};

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState([]);
  const orderPlaced = router.query.placed === '1';

  useEffect(() => {
    const hasToken = typeof window !== 'undefined' && localStorage.getItem('token');
    if (!hasToken) {
      setOrders([]);
      return;
    }
    api.myOrders()
      .then(({ data }) => setOrders(data.orders))
      .catch((err) => {
        if (err.response && err.response.status === 401) {
          setOrders([]);
        } else {
          console.error('Failed to load orders:', err);
        }
      });
  }, []);

  return (
    <div className="commerce-page">
      <header className="commerce-page-heading">
        <span className="commerce-heading-icon"><OrderIcon /></span>
        <div>
          <p className="commerce-eyebrow">YOUR PURCHASES</p>
          <h1>Your Orders</h1>
          <p className="commerce-heading-copy">A little home for everything you have ordered.</p>
        </div>
      </header>

      <section className="commerce-panel orders-panel" aria-label="Your orders">
        {orderPlaced && (
          <p className="order-success-message" role="status">Your order was placed successfully.</p>
        )}
        {orders.length === 0 ? (
          <div className="utility-empty-state">
            <span className="utility-empty-icon"><OrderIcon /></span>
            <h2>No orders yet.</h2>
            <p>Your purchases will appear here when you find something you love.</p>
            <Link href="/" className="utility-action-link">Explore Marketplace</Link>
          </div>
        ) : (
          <div className="order-list">
            {orders.map((order) => (
              <article className="order-card" key={order.id}>
                <div className="order-card-top">
                  <div>
                    <p className="commerce-eyebrow">ORDER PLACED</p>
                    <time className="order-date" dateTime={order.createdAt}>
                      {new Date(order.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                    </time>
                  </div>
                  <span className={`order-status ${statusClass[order.status] || 'is-pending'}`}>
                    {order.status}
                  </span>
                </div>
                <div className="order-item-list">
                  {order.items.map((item) => (
                    <div className="order-item-row" key={item.id}>
                      <span>{item.product?.title || 'Product'} × {item.quantity}</span>
                      <span>${(Number(item.unitPrice) * item.quantity).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
                {order.address && (
                  <p className="order-delivery-address">
                    Delivering to: {[order.address.line1, order.address.line2, order.address.city, order.address.state, order.address.zip, order.address.country]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                )}
                <div className="order-card-bottom">
                  <span>{order.items.reduce((quantity, item) => quantity + item.quantity, 0)} {order.items.reduce((quantity, item) => quantity + item.quantity, 0) === 1 ? 'item' : 'items'}</span>
                  <strong>${Number(order.totalAmount).toFixed(2)}</strong>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
