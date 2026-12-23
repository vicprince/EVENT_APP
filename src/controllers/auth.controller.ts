require("dotenv").config();

import { Request, Response, NextFunction } from "express";
// import { session } from "express-session";


const jwt = require("jsonwebtoken");
// const { Server } = require("socket.io");
const userModel = require("../models/users.model");
const logger = require("../utils/logger");
const JWT_SECRET = process.env.JWT_SECRET;

interface RegisterBody {
  username: string;
  email: string;
  password: string;
  role: string;
  fullName?: string;
  occupation?: string;
}

interface ResetBody {
  username: string;
  password: string;
  new_password: string;
}

interface AuthenticatedUser extends Express.User {
  _id: import("mongoose").Types.ObjectId;
  username: string;
}

// Matches maxlength on fullName and occupation in users.model.
const MAX_PROFILE_TEXT = 100;

// Trims a free-text profile field. Anything that isn't a non-empty string becomes undefined,
// so it is simply left unset on the user instead of being stored as an empty string.
function cleanText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

//register user
async function registerUser(
  req: Request<{}, unknown, RegisterBody>,
  res: Response,
): Promise<void> {
  try {
    const { username, email, password, role } = req.body ?? {};
    const fullName = cleanText(req.body?.fullName);
    const occupation = cleanText(req.body?.occupation);

    if(!username || !email || !password || !role ){
        logger.error("registerUser: All fields are required");
        res.status(400).json({
            message: 'All fields are required'
        });
        return;
    };

    // The signup form can't make occupation depend on the chosen role, so it's enforced here.
    if (role === "attendee" && !occupation) {
      logger.error("registerUser: occupation is required for attendees");
      res.status(400).json({
        error: "Occupation is required for attendees",
      });
      return;
    }

    if (
      (fullName && fullName.length > MAX_PROFILE_TEXT) ||
      (occupation && occupation.length > MAX_PROFILE_TEXT)
    ) {
      res.status(400).json({
        error: `Full name and occupation must be ${MAX_PROFILE_TEXT} characters or fewer`,
      });
      return;
    }

    const user = await userModel.register(
      new userModel({ username, email, role, fullName, occupation }),
      password,
    );
    //automatically log in the registered
    req.login(user, (error: unknown) => {
      if (error) {
        logger.error("Unable to sign in", error);
        return res.status(500).render("signup", {
          error:
            "Registration successful, but automatic login failed. Please log in.",
        });
      }
      //jwt
      const token = jwt.sign(
        {
          userId: user._id.toString(),
          username: user.username,
        },
        JWT_SECRET,
        {
          expiresIn: "5m",
        },
      );
      res.cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        maxAge: 5 * 60 * 1000,
        path: "/",
      });
      // return res.redirect('/')
      logger.info(`registerUser: User: ${user.email} signed in`)
      return res.render("dashboard", {user: req.user})
      // return res.status(400).json({
      //   message: "Successfully signed in",
      //   user:user
      // });
    });
  } catch (error: any) {
    logger.error("Registration controller error", {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
    });
    if (error.code === 11000) {
      res.status(409).json({
        error: "Username or email already registered",
      });
      return;
      // return res.status(409).render('signup', {
      // error: 'Username or email already registered'
    }
    res.status(400).json({
      error: error.message,
    });

    // return res.status(400).render('signup', {
    //     error: error.message
    // });
  }
}

//password reset
async function resetPassword(req: Request, res: Response) {
  const { username, password, new_password } = req.body as ResetBody;
  try {
    const user = await userModel.findOne({ username });

    if (!user) {
      logger.error("resetPassword:user not found");
      return res.status(404).json({
        error: "User not found",
      });
      // return res.status(404).render('reset',{
      //     error: 'User not found'
      // });
    }
    await user.changePassword(password, new_password);
    logger.info(`resetPassword: ${user.email}:Password successfully changed`);
    return res.render("reset-password", {user: req.user})
    // return res.status(200).json({
    //   message: "Password successfully changed",
    // });
    // return res.redirect('/')
  } catch (error: any) {
        logger.error("Password Reset", {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
    });
    return res.status(400).json({
      error: error.message,
    });
  }
}

//login
async function userLogin(req: Request, res: Response): Promise<void> {
  const user = req.user as AuthenticatedUser ;
  if (!user) {
    logger.info("userLogin: user authentication failed");
    res.status(400).json({
      message: "user authentication failed",
    });
    return;
  }
  //jwt
  const token = jwt.sign(
    {
      userId: user._id.toString(),
      username: user.username,
    },
    JWT_SECRET,
    {
      expiresIn: "5m",
    },
  );
  res.cookie("token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 5 * 60 * 1000,
    path: "/",
  });
  logger.info( `userLogin: user:${user.username} signed in successfully`)
  return res.render("dashboard", {user: req.user})
  // res.status(201).json({ message: "Successfully signed in" });
}

async function userLogout(req:Request,res:Response,next:NextFunction):Promise<void> {
    // const userId = req.user ? (req.user as AuthenticatedUser)._id.toString() : undefined;
    //logout of passport
    req.logout((error: unknown):void => {
        if(error){
            logger.error('userLogout: failed to log user out')
            next(error);
            return;
        }
        // / Destroy server-side session
        req.session.destroy((error: Error | null): void => {
            if (error) {
                next(error);
                return;
            }
        })
            //clear jwt token
        res.clearCookie("token", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            path: "/",
        });
        // Clear Passport session cookie
        res.clearCookie("connect.sid", {
            path: "/",
        });
        logger.info('userLogout: user logged out successfully');
        // res.status(200).json({
        //     message: 'user logged out successfully'
        // });
        return res.render("login")
        return; 
    }


)}

module.exports = {
    registerUser,userLogin,userLogout,resetPassword
}
