import { getStore } from '@netlify/blobs';
import { handle } from '../service.mjs';

export const config = {
  path: '/api/likes',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 80 }
};

export default async function (request) {
  // A preview must never edit the station's production tally.
  if (new URL(request.url).hostname !== 'pd-wave-likes.netlify.app') {
    return new Response(null, {status: 404});
  }
  return handle(request, () => getStore({name: 'pd-wave-likes', consistency: 'strong'}));
}
