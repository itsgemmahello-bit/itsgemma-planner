import * as S0 from './_lib/store.js';
import * as U from './_lib/users.js';
import * as H from './_lib/hub.js';
import { json, safe, v2 } from './_lib/http.js';

// GET -> the signed-in person's name and their own hub (lists and calendar). Nobody else's, ever.
const handler = safe(async (event) => {
  if (event.httpMethod !== 'GET') return json(405, { error: 'GET only' });
  const S = S0.open(event);
  const user = await U.current(S, event);
  if (!user) return json(401, { error: 'Not signed in.' });
  const hub = (await S.get(`hub/${user.id}`)) || H.empty();
  return json(200, { name: user.name, email: user.email, hub });
});

export { handler as run };
export default v2(handler);
