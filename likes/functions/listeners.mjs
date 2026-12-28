import { getStore } from '@netlify/blobs';
import { handleListeners } from '../listeners.mjs';

export const config = {
  path: '/api/listeners',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip','domain'], windowSize: 60, windowLimit: 120 }
};

export default async function (request) {
  if (new URL(request.url).hostname !== 'pd-wave-likes.netlify.app') {
    return new Response(null, {status:404});
  }
  return handleListeners(request, () => getStore({name:'pd-wave-presence',consistency:'strong'}));
}
