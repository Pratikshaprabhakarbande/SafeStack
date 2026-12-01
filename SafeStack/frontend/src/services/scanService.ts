import api from './api';

export const scanService = {
  createScan: async (projectId: string, fresh: boolean = false) => {
    const response = await api.post('/scans', { projectId, fresh });
    return response.data;
  },

  getScanStatus: async (scanId: string) => {
    const response = await api.get(`/scans/${scanId}`);
    return response.data;
  },

  getScanResults: async (scanId: string) => {
    const response = await api.get(`/scans/${scanId}/results`);
    return response.data;
  },
};
