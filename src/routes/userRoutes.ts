import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import { upload } from "../controllers/authController";
import { getMe, updateMe, applyToBeHost } from "../controllers/userController";

const router = Router();
/**
 * @swagger
 * tags:
 *   name: Users
 *   description: API endpoints for user profile management
 */

/**
 * @swagger
 * /api/users/me:
 *   get:
 *     summary: Get currently authenticated user's profile
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Returns authenticated user profile
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               data:
 *                 id: "64f123abc123"
 *                 username: "johndoe"
 *                 email: "johndoe@example.com"
 *                 role: "host"
 *                 displayName: "John Doe"
 *                 businessName: "Doe Rentals"
 *                 phone: "+2348012345678"
 *                 avatar: "https://res.cloudinary.com/demo/image/upload/avatar.jpg"
 *                 isVerified: true
 *                 createdAt: "2026-03-31T09:00:00.000Z"
 *                 updatedAt: "2026-03-31T10:00:00.000Z"
 *       401:
 *         description: User is not authenticated
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: "Not authenticated"
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: "User not found"
 *       500:
 *         description: Server error while fetching profile
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: "Server error while fetching profile"
 */
router.get("/me", protect, getMe as any);
/**
 * @swagger
 * /api/users/me:
 *   put:
 *     summary: Update the authenticated user's profile
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               displayName:
 *                 type: string
 *                 example: "John Doe"
 *               businessName:
 *                 type: string
 *                 example: "Doe Rentals"
 *               phone:
 *                 type: string
 *                 example: "+2348012345678"
 *               avatar:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Profile updated successfully
 *         content:
 *           application/json:
 *             example:
 *               success: true
 *               message: "Profile updated successfully"
 *               data:
 *                 id: "64f123abc123"
 *                 username: "johndoe"
 *                 email: "johndoe@example.com"
 *                 role: "host"
 *                 displayName: "John Doe"
 *                 businessName: "Doe Rentals"
 *                 phone: "+2348012345678"
 *                 avatar: "https://res.cloudinary.com/demo/image/upload/avatar.jpg"
 *                 updatedAt: "2026-03-31T12:00:00.000Z"
 *       401:
 *         description: User is not authenticated
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: "Not authenticated"
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: "User not found"
 *       500:
 *         description: Server error during profile update
 *         content:
 *           application/json:
 *             example:
 *               success: false
 *               message: "Server error during profile update"
 */
router.patch("/me", protect, upload.single("avatar"), updateMe as any);

/**
 * @swagger
 * /api/users/apply-host:
 *   post:
 *     summary: Apply to become a host
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Application submitted successfully
 *       400:
 *         description: Already a host or application pending
 *       401:
 *         description: Not authenticated
 *       500:
 *         description: Server error
 */
router.post("/apply-host", protect, applyToBeHost as any);

export default router;
