import api from './api';

export const projectService = {
  uploadProject: async (file: File, onProgress?: (percent: number) => void, signal?: AbortSignal) => {
    const formData = new FormData();
    formData.append('project', file);

    const response = await api.post('/projects/upload', formData, {
      // Do NOT set Content-Type manually — the browser must auto-set
      // "multipart/form-data; boundary=..." from the FormData object.
      // Explicitly setting it strips the boundary and breaks multer parsing.
      timeout: 600000, // 10 min — large uploads need more than the default 120s
      signal,
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const percent = Math.round(
            (progressEvent.loaded * 100) / progressEvent.total
          );
          onProgress(percent);
        }
      },
    });

    return response.data;
  },

  importGitHubRepo: async (repoUrl: string, branch?: string, signal?: AbortSignal) => {
    const response = await api.post(
      '/projects/github',
      { repoUrl, branch },
      {
        timeout: 60000, // 60s timeout for clone operations
        signal,
      }
    );
    return response.data;
  },

  getProjects: async () => {
    const response = await api.get('/projects');
    return response.data;
  },

  getProject: async (id: string) => {
    const response = await api.get(`/projects/${id}`);
    return response.data;
  },

  getScanHistory: async (id: string) => {
    const response = await api.get(`/projects/${id}/scans`);
    return response.data;
  },

  connectGitHubRepo: async (id: string, repoUrl: string, defaultBranch?: string) => {
    const response = await api.post(`/projects/${id}/connect-github`, { repoUrl, defaultBranch });
    return response.data;
  },

  deleteProject: async (id: string) => {
    const response = await api.delete(`/projects/${id}`);
    return response.data;
  },
};
