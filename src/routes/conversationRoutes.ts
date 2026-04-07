import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import {
	validate,
	createConversationRules,
	paginationRules,
} from "../middleware/validate";
import {
	createConversation,
	getUserConversations,
	getConversation,
	markConversationRead,
	archiveConversation,
} from "../controllers/conversationController";

const router = Router();
router.use(protect);

router.post("/", createConversationRules, validate, createConversation);
router.get("/", paginationRules, validate, getUserConversations);
router.get("/:id", getConversation);
router.patch("/:id/read", markConversationRead);
router.delete("/:id", archiveConversation);

export default router;
