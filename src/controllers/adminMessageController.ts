import { Response } from "express";
import Conversation from "../models/Conversation";
import Message from "../models/Message";
import { AuthenticatedRequest } from "../types/auth.types";

export const adminGetAllConversations = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const conversations = await Conversation.find()
      .populate("participants", "username avatar displayName email role")
      .populate("property", "title images location")
      .populate({
        path: "lastMessage",
        populate: { path: "sender", select: "username" },
      })
      .sort({ updatedAt: -1 });

    return res.json({
      success: true,
      data: conversations,
    });
  } catch (error: any) {
    console.error("adminGetAllConversations error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch conversations" });
  }
};

export const adminGetConversationMessages = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { conversationId } = req.params;

    const messages = await Message.find({ conversation: conversationId })
      .populate("sender", "username avatar displayName email")
      .sort({ createdAt: 1 });

    return res.json({
      success: true,
      data: messages,
    });
  } catch (error: any) {
    console.error("adminGetConversationMessages error:", error);
    return res.status(500).json({ success: false, message: "Failed to fetch messages" });
  }
};
