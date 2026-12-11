// Law names from class names (LA-7).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class BalanceNeverNegativeLaw extends OkLaw {}
class HTTPRetryLaw extends OkLaw {}
class OAuth2TokenLaw extends OkLaw {}
class LoginTest extends OkLaw {}
class Bylaw extends OkLaw {}
class Balance_NeverLaw extends OkLaw {}
const WalletLaw = class extends OkLaw {};

for (const L of [BalanceNeverNegativeLaw, HTTPRetryLaw, OAuth2TokenLaw, LoginTest, Bylaw, Balance_NeverLaw, WalletLaw]) {
  lawTest(() => new L());
}
