import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import {
	validate,
	sendMessageRules,
	editMessageRules,
	paginationRules,
} from "../middleware/validate";
import {
	sendMessage,
	getMessages,
	editMessage,
	deleteMessage,
	markMessageRead,
	getUnreadCount,
} from "../controllers/messageController";

// mergeParams: true so :conversationId from parent router is available
const router = Router({ mergeParams: true });
router.use(protect);

// Scoped under /api/conversations/:conversationId/messages
router.post("/", sendMessageRules, validate, sendMessage);
router.get("/", paginationRules, validate, getMessages);
router.get("/unread", getUnreadCount);

// Standalone under /api/messages/:id
router.patch("/:id", editMessageRules, validate, editMessage);
router.delete("/:id", deleteMessage);
router.patch("/:id/read", markMessageRead);

export default router;
