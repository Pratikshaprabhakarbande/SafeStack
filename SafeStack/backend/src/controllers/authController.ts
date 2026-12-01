import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth/authService';

export const register = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Name, email, and password are required' },
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Password must be at least 6 characters' },
      });
    }

    const result = await AuthService.register(name, email, password);

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: result,
    });
  } catch (error: any) {
    if (error.message.includes('already exists')) {
      return res.status(409).json({
        success: false,
        error: { code: 'DUPLICATE_USER', message: error.message },
      });
    }
    next(error);
  }
};

export const login = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Email and password are required' },
      });
    }

    const result = await AuthService.login(email, password);

    res.json({
      success: true,
      message: 'Logged in successfully',
      data: result,
    });
  } catch (error: any) {
    return res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: error.message },
    });
  }
};

export const getMe = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = (req as any).user;
    res.json({
      success: true,
      data: { user },
    });
  } catch (error) {
    next(error);
  }
};
