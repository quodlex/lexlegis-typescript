import { lawTest } from '@quodlex/lexlegis/node';

lawTest(() => {
  throw new Error('factory boom at registration');
});
