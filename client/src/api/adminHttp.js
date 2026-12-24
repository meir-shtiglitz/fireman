import axios from 'axios';

// Scope the credential to the management API origin, never to arbitrary URLs.
const api = axios.create();
api.interceptors.request.use(config => {
    const configured = new URL(process.env.REACT_APP_API_URL || '/api', window.location.origin);
    const destination = new URL(config.url, window.location.origin);
    if (destination.origin !== configured.origin ||
        !destination.pathname.startsWith(configured.pathname.replace(/\/$/, '') + '/')) {
        throw new Error('Unexpected management API URL');
    }
    const token = localStorage.getItem('token');
    if (token) config.headers = { ...config.headers, Authorization: 'Bearer ' + token };
    return config;
});
export default api;
