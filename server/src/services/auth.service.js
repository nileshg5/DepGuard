import bcrypt from 'bcrypt';
import { User } from '../models/user.model.js';
import { AppError } from '../utils/AppError.js';
import { signToken } from './token.service.js';

const BCRYPT_ROUNDS = 12;
const INVALID_CREDENTIALS = 'Invalid email or password';

let dummyHashPromise;

function getDummyHash() {
  dummyHashPromise ??= bcrypt.hash('timing-equalisation-only', BCRYPT_ROUNDS);
  return dummyHashPromise;
}

export async function register({ name, email, password }, config) {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const user = await User.create({ name, email, passwordHash });
  return { user, token: signToken(user.id, config) };
}

export async function login({ email, password }, config) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const hash = user?.passwordHash ?? (await getDummyHash());
  const matches = await bcrypt.compare(password, hash);

  if (!user || !matches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', INVALID_CREDENTIALS);
  }

  return { user, token: signToken(user.id, config) };
}

export function getUserById(id) {
  return User.findById(id);
}
