import i18n from './i18n';
import { ensureAccessToken, expireSession, getAuthEpoch, getTokenVersion, refreshSession } from './auth';
import { API_URL, ApiError, responseError, send } from './http';

export interface UploadProgress {
  loaded: number;
  total: number;
}

interface XhrResult {
  status: number;
  body: string;
  headers: Record<string, string>;
}

function xhrPost(path: string, token: string, formData: FormData, onProgress?: (progress: UploadProgress) => void): Promise<XhrResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    if (onProgress) {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress({ loaded: event.loaded, total: event.total });
      };
    }
    xhr.onload = () => {
      const headers: Record<string, string> = {};
      xhr.getAllResponseHeaders().split('\r\n').forEach((linha) => {
        const indice = linha.indexOf(':');
        if (indice > 0) headers[linha.slice(0, indice).trim().toLowerCase()] = linha.slice(indice + 1).trim();
      });
      resolve({ status: xhr.status, body: xhr.responseText ?? '', headers });
    };
    xhr.onerror = () => reject(new ApiError(i18n.t('api.network'), 0));
    xhr.ontimeout = () => reject(new ApiError(i18n.t('api.network'), 0));
    xhr.send(formData);
  });
}

export async function uploadMultipart<T>(path: string, formData: FormData, onProgress?: (progress: UploadProgress) => void): Promise<T> {
  let token = await ensureAccessToken();
  const epoch = getAuthEpoch();
  const observedVersion = getTokenVersion();

  for (let attempt = 0; attempt < 2; attempt++) {
    if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);
    const result = await xhrPost(path, token, formData, onProgress);
    if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);

    if (result.status === 401 && attempt === 0) {
      await refreshSession(observedVersion);
      if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);
      token = await ensureAccessToken();
      continue;
    }
    if (result.status === 401) expireSession(epoch);

    const headers = new Headers(result.headers);
    headers.delete('content-length');
    const semCorpo = result.status === 204 || result.status === 205 || result.status === 304;
    const response = new Response(semCorpo ? null : result.body, { status: result.status, headers });
    if (!response.ok) throw await responseError(response);
    if (response.status === 204) return undefined as T;
    return await response.json() as T;
  }
  throw new ApiError(i18n.t('api.unauthorized'), 401);
}

export async function downloadAuthed(path: string): Promise<Response> {
  let token = await ensureAccessToken();
  const epoch = getAuthEpoch();
  const observedVersion = getTokenVersion();

  for (let attempt = 0; attempt < 2; attempt++) {
    if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);
    const response = await send(path, {
      headers: { Accept: '*/*', Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);

    if (response.status === 401 && attempt === 0) {
      await refreshSession(observedVersion);
      if (epoch !== getAuthEpoch()) throw new ApiError(i18n.t('api.unauthorized'), 401);
      token = await ensureAccessToken();
      continue;
    }
    if (response.status === 401) expireSession(epoch);
    if (!response.ok) throw await responseError(response);
    return response;
  }
  throw new ApiError(i18n.t('api.unauthorized'), 401);
}
