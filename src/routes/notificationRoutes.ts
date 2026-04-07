import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import { validate, paginationRules } from "../middleware/validate";
import {
	getNotifications,
	getUnreadCount,
	markAllNotificationsRead,
	markNotificationRead,
	deleteNotification,
} from "../controllers/notificationController";

const router = Router();
router.use(protect);

router.get("/", paginationRules, validate, getNotifications);
router.get("/unread-count", getUnreadCount);
router.patch("/read-all", markAllNotificationsRead);
router.patch("/:id/read", markNotificationRead);
router.delete("/:id", deleteNotification);

export default router;
