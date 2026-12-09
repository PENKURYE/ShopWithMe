const axios = require('axios');

/**
 * Platform-agnostic API client shared by the web and mobile apps.
 * Token storage differs per platform (localStorage on web, SecureStore on mobile),
 * so it's injected rather than hardcoded here.
 *
 * Usage (web):
 *   const api = createApiClient({
 *     baseURL: process.env.NEXT_PUBLIC_API_URL,
 *     getToken: () => localStorage.getItem('token'),
 *   });
 *
 * Usage (mobile):
 *   const api = createApiClient({
 *     baseURL: process.env.EXPO_PUBLIC_API_URL,
 *     getToken: () => SecureStore.getItemAsync('token'),
 *   });
 */
function createApiClient({ baseURL, getToken }) {
  const instance = axios.create({ baseURL });

  instance.interceptors.request.use(async (config) => {
    const token = getToken ? await getToken() : null;
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  });

  let sessionEnded = null;
  let passwordChange = null;
  instance.interceptors.response.use(undefined, async (error) => {
    // Login answers 401 for a wrong password, which says nothing about a login already saved.
    const rejected = error.response?.status === 401 && error.config?.url !== '/auth/login';
    const sent = rejected && error.config?.headers?.Authorization;
    // A password change ends the old login before the new one is saved here, so wait for that first.
    if (sent && error.config.url !== '/auth/password') await passwordChange;
    // A late reply to a request sent before the login changed says nothing about the new login.
    if (sent && sent === `Bearer ${await getToken()}`) await sessionEnded?.();
    throw error;
  });

  return {
    // Calls handler when the server no longer accepts the saved login. Returns a function that removes it.
    onSessionEnded: (handler) => {
      sessionEnded = handler;
      return () => { if (sessionEnded === handler) sessionEnded = null; };
    },

    // Auth
    register: (data) => instance.post('/auth/register', data),
    login: (data) => instance.post('/auth/login', data),
    me: (config) => instance.get('/auth/me', config),
    updateProfile: (data) => instance.put('/auth/me', data),
    // `save` stores the new login from the reply.
    changePassword: (data, save) => {
      const change = instance.put('/auth/password', data).then(save);
      passwordChange = change.catch(() => {});
      return change;
    },
    forgotPassword: (email) => instance.post('/auth/forgot-password', { email }),
    resetPassword: (data) => instance.post('/auth/reset-password', data),

    // Seller
    becomeSeller: (data) => instance.post('/sellers/become', data),
    getMyStore: () => instance.get('/sellers/me'),
    updateStore: (data) => instance.put('/sellers/me', data),
    sellerEarnings: () => instance.get('/sellers/earnings'),
    payoutDetails: () => instance.get('/sellers/payout-details'),
    savePayoutDetails: (formData) => instance.put('/sellers/payout-details', formData),
    payoutKhqr: () => instance.get('/sellers/payout-details/khqr', { responseType: 'blob' }),
    getSellerDashboard: () => instance.get('/sellers/dashboard'),
    listSellerProducts: (params) => instance.get('/sellers/products', { params }),
    getSellerProduct: (id) => instance.get(`/sellers/products/${id}`),
    listSellerCategories: () => instance.get('/sellers/categories'),
    uploadProductImages: (formData) => instance.post('/sellers/images', formData),

    // Products (marketplace)
    listProducts: (params) => instance.get('/products', { params }),
    listCategories: (params) => instance.get('/products/categories', { params }),
    getProduct: (id) => instance.get(`/products/${id}`),
    createProduct: (data) => instance.post('/products', data),
    updateProduct: (id, data) => instance.put(`/products/${id}`, data),
    deleteProduct: (id) => instance.delete(`/products/${id}`),

    // Reviews
    productReviews: (id, page = 1) => instance.get(`/products/${id}/reviews`, { params: { page } }),
    myReview: (id) => instance.get(`/products/${id}/reviews/mine`),
    saveReview: (id, data) => instance.put(`/products/${id}/reviews/mine`, data),
    deleteReview: (id) => instance.delete(`/products/${id}/reviews/mine`),
    setReviewHidden: (reviewId, hidden) => instance.patch(`/admin/reviews/${reviewId}`, { hidden }),

    // Cart
    getCart: () => instance.get('/cart'),
    addToCart: (data) => instance.post('/cart', data),
    updateCartItem: (id, data) => instance.put(`/cart/${id}`, data),
    removeCartItem: (id) => instance.delete(`/cart/${id}`),

    // Orders
    checkout: (data) => instance.post('/orders/checkout', data),
    payOrder: (id, data) => instance.post(`/orders/${id}/pay`, data),
    paymentStatus: (id) => instance.get(`/orders/${id}/payment`),
    cancelOrder: (id) => instance.post(`/orders/${id}/cancel`),
    myAddresses: () => instance.get('/orders/addresses'),

    // Buyer address book
    listAddresses: () => instance.get('/addresses'),
    createAddress: (data) => instance.post('/addresses', data),
    updateAddress: (id, data) => instance.put(`/addresses/${id}`, data),
    setDefaultAddress: (id) => instance.patch(`/addresses/${id}/default`),
    archiveAddress: (id) => instance.delete(`/addresses/${id}`),
    myOrders: () => instance.get('/orders/mine'),
    mySales: () => instance.get('/orders/sales'),
    updateOrderStatus: (id, status, shipment) => instance.put(`/orders/${id}/status`, { status, ...shipment }),
    updateSaleStatus: (id, status) => instance.put(`/orders/sales/${id}/status`, { status }),
    updateTracking: (orderId, shipment) => instance.put(`/orders/${orderId}/tracking`, shipment),
    cancelOrderItem: (itemId) => instance.patch(`/orders/items/${itemId}/cancel`),

    // Warranties
    myWarranties: () => instance.get('/warranties/mine'),
    submitWarrantyClaim: (entitlementId, data) => instance.post(`/warranties/entitlements/${entitlementId}/claims`, data),
    sellerWarrantyPolicies: () => instance.get('/warranties/seller/policies'),
    saveWarrantyPolicy: (productId, data) => instance.put(`/warranties/seller/products/${productId}/policy`, data),
    sellerWarrantyClaims: () => instance.get('/warranties/seller/claims'),
    updateWarrantyClaim: (id, data) => instance.patch(`/warranties/seller/claims/${id}`, data),
    cancelWarrantyClaim: (id) => instance.patch(`/warranties/claims/${id}/cancel`),

    // Refunds
    myRefunds: () => instance.get('/refunds/mine'),
    requestRefund: (data) => instance.post('/refunds', data),
    cancelRefund: (id) => instance.patch(`/refunds/${id}/cancel`),
    sellerRefunds: () => instance.get('/refunds/seller'),
    updateSellerRefund: (id, data) => instance.patch(`/refunds/seller/${id}`, data),
    processSellerRefund: (id) => instance.post(`/refunds/seller/${id}/process`),

    // The shop owner
    adminPayments: () => instance.get('/admin/payments'),
    adminKhqr: (sellerId) => instance.get(`/admin/sellers/${sellerId}/khqr`, { responseType: 'blob' }),
    recordPayout: (data) => instance.post('/admin/payouts', data),
    retryRefund: (id) => instance.post(`/admin/refunds/${id}/retry`),
    finishRefund: (id, reference) => instance.post(`/admin/refunds/${id}/done`, { reference }),
    solvePayment: (id) => instance.post(`/admin/payments/${id}/done`),

    // Support and notifications
    mySupportTickets: () => instance.get('/support/mine'),
    sellerSupportTickets: () => instance.get('/support/seller'),
    createSupportTicket: (data) => instance.post('/support/tickets', data),
    getSupportTicket: (id) => instance.get(`/support/tickets/${id}`),
    sendSupportMessage: (id, data) => instance.post(`/support/tickets/${id}/messages`, data),
    uploadSupportAttachments: (id, formData) => instance.post(`/support/tickets/${id}/attachments`, formData),
    updateSupportTicket: (id, data) => instance.patch(`/support/seller/${id}`, data),
    addSupportNote: (id, data) => instance.post(`/support/seller/${id}/notes`, data),
    sellerSupportStaff: () => instance.get('/support/seller/staff'),
    addSellerSupportStaff: (data) => instance.post('/support/seller/staff', data),
    removeSellerSupportStaff: (id) => instance.delete(`/support/seller/staff/${id}`),
    myNotifications: () => instance.get('/support/notifications'),
    markNotificationRead: (id) => instance.patch(`/support/notifications/${id}/read`),
    markAllNotificationsRead: () => instance.patch('/support/notifications/read-all'),

    raw: instance,
  };
}

module.exports = { createApiClient };
