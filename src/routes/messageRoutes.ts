import { Router } from "express";
import { protect } from "../middleware/authMiddleware";
import {
  sendMessage,
  getConversations,
  getMessages,
  streamMessages,
} from "../controllers/messageController";

const router = Router();

router.get("/stream", protect, streamMessages as any);
router.get("/conversations", protect, getConversations as any);
router.get("/messages/:conversationId", protect, getMessages as any);
router.post("/send", protect, sendMessage as any);

export default router;
