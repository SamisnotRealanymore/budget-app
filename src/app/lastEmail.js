// The email last used on this device, so the sign-in form can fill it in.
import { normalizeEmail } from '../crypto.js';
import { readSetting, writeSetting } from '../device.js';

const KEY = 'budget.lastEmail';
export const lastEmail = () => readSetting(KEY);
export const rememberEmail = (email) => writeSetting(KEY, normalizeEmail(email));
