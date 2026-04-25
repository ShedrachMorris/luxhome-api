import { Router } from "express";
import { protect, adminOnly } from "../middleware/authMiddleware";
import {
  adminGetAllConversations,
  adminGetConversationMessages,
} from "../controllers/adminMessageController";

const router = Router();

router.get("/conversations", protect, adminOnly as any, adminGetAllConversations as any);
router.get("/messages/:conversationId", protect, adminOnly as any, adminGetConversationMessages as any);

export default router;
