import jwt from 'jsonwebtoken';

const ALGORITHM = 'HS256';

export function signToken(userId, { jwtSecret, jwtExpiresIn }) {
  return jwt.sign({ sub: userId }, jwtSecret, { algorithm: ALGORITHM, expiresIn: jwtExpiresIn });
}

export function verifyToken(token, jwtSecret) {
  return jwt.verify(token, jwtSecret, { algorithms: [ALGORITHM] });
}
