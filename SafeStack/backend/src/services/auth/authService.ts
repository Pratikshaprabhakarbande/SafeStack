import jwt from 'jsonwebtoken';
import User, { IUser } from '../../models/User';
import config from '../../config/environment';

export interface AuthPayload {
  userId: string;
  email: string;
  role: string;
}

export class AuthService {
  /**
   * Generate JWT Access Token
   */
  static generateToken(user: IUser): string {
    const payload: AuthPayload = {
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
    };
    return jwt.sign(payload, config.jwt.secret, {
      expiresIn: config.jwt.expiresIn as any,
    });
  }

  /**
   * Register a new user
   */
  static async register(name: string, email: string, password: string) {
    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password,
    });

    const token = this.generateToken(user);
    const userObj = user.toObject();
    delete (userObj as any).password;

    return { user: userObj, token };
  }

  /**
   * Login user
   */
  static async login(email: string, password: string) {
    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
    if (!user) {
      throw new Error('Invalid email or password');
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      throw new Error('Invalid email or password');
    }

    const token = this.generateToken(user);
    const userObj = user.toObject();
    delete (userObj as any).password;

    return { user: userObj, token };
  }
}
