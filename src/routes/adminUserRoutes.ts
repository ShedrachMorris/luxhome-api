import { Router } from "express";
import {
  getAllUsers,
  getUserById,
  updateUserRole,
  deleteUser,
  toggleUserVerification,
  rejectHostApplication,
} from "../controllers/adminUserController";
import { protect, adminOnly } from "../middleware/authMiddleware";

const router = Router();

router.use(protect);
router.use(adminOnly as any);

router.get("/", getAllUsers as any);
router.get("/:id", getUserById as any);
router.patch("/:id/role", updateUserRole as any);
router.patch("/:id/reject-host", rejectHostApplication as any);
router.patch("/:id/verify", toggleUserVerification as any);
router.delete("/:id", deleteUser as any);

export default router;
