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
 *     baseURL: 'http://localhost:4000/api',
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

  return {
    // Auth
    register: (data) => instance.post('/auth/register', data),
    login: (data) => instance.post('/auth/login', data),
    me: () => instance.get('/auth/me'),

    // Seller
    becomeSeller: (data) => instance.post('/sellers/become', data),
    getMyStore: () => instance.get('/sellers/me'),
    updateStore: (data) => instance.put('/sellers/me', data),
    getSellerDashboard: () => instance.get('/sellers/dashboard'),
    listSellerProducts: (params) => instance.get('/sellers/products', { params }),
    getSellerProduct: (id) => instance.get(`/sellers/products/${id}`),
    listSellerCategories: () => instance.get('/sellers/categories'),
    uploadProductImages: (formData) => instance.post('/sellers/images', formData),

    // Products (marketplace)
    listProducts: (params) => instance.get('/products', { params }),
    getProduct: (id) => instance.get(`/products/${id}`),
    createProduct: (data) => instance.post('/products', data),
    updateProduct: (id, data) => instance.put(`/products/${id}`, data),
    deleteProduct: (id) => instance.delete(`/products/${id}`),

    // Cart
    getCart: () => instance.get('/cart'),
    addToCart: (data) => instance.post('/cart', data),
    updateCartItem: (id, data) => instance.put(`/cart/${id}`, data),
    removeCartItem: (id) => instance.delete(`/cart/${id}`),

    // Orders
    checkout: (data) => instance.post('/orders/checkout', data),
    myOrders: () => instance.get('/orders/mine'),
    mySales: () => instance.get('/orders/sales'),
    updateOrderStatus: (id, status) => instance.put(`/orders/${id}/status`, { status }),
    updateSaleStatus: (id, status) => instance.put(`/orders/sales/${id}/status`, { status }),

    raw: instance,
  };
}

module.exports = { createApiClient };
