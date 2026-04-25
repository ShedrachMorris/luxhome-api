import { Request, Response } from "express";
import mongoose from "mongoose";
import Conversation from "../models/Conversation";
import Message from "../models/Message";
import Property from "../models/Property";
import User from "../models/User";
import { emitToUser, addClient } from "../utils/sse";
import { AuthenticatedRequest } from "../types/auth.types";
import { sendNewMessageNotification } from "../utils/emailService";

export const streamMessages = (req: AuthenticatedRequest, res: Response) => {
  if (!req.user?.id) {
    return res.status(401).json({ success: false, message: "Unauthorized" });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const removeClient = addClient(req.user.id, res);

  req.on("close", () => {
    removeClient();
  });
};

export const sendMessage = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { receiverId, content, propertyId } = req.body;
    const senderId = req.user?.id;

    if (!senderId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (!receiverId) {
      return res
        .status(400)
        .json({ success: false, message: "Receiver ID is required" });
    }

    if (!content?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Message content required" });
    }

    if (!mongoose.Types.ObjectId.isValid(receiverId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid receiver ID" });
    }

    if (propertyId && !mongoose.Types.ObjectId.isValid(propertyId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid property ID" });
    }

    const query: any = {
      participants: { $all: [senderId, receiverId] },
    };

    if (propertyId) {
      query.property = propertyId;
    } else {
      query.property = { $exists: false };
    }

    let conversation = await Conversation.findOne(query);

    if (!conversation) {
      conversation = await Conversation.create({
        participants: [senderId, receiverId],
        property: propertyId || undefined,
      });
    }

    const message = await Message.create({
      conversation: conversation._id,
      sender: senderId,
      content: content.trim(),
    });

    conversation.lastMessage = message._id as any;
    await conversation.save();

    const populatedMessage = await message.populate(
      "sender",
      "username avatar displayName",
    );

    emitToUser(receiverId, "new_message", {
      message: populatedMessage,
      conversationId: conversation._id,
    });

    emitToUser(senderId, "new_message", {
      message: populatedMessage,
      conversationId: conversation._id,
    });

    (async () => {
      try {
        const receiver = await User.findById(receiverId);
        if (receiver && receiver.email) {
          const sender = await User.findById(senderId);
          const senderName =
            sender?.displayName || sender?.username || "Someone";
          const receiverName =
            receiver.displayName || receiver.username || "there";

          await sendNewMessageNotification(
            receiver.email,
            receiverName,
            senderName,
            content,
            conversation._id.toString(),
          );
        }
      } catch (err) {
        console.error("Error triggering message email notification:", err);
      }
    })();

    return res.status(201).json({
      success: true,
      data: populatedMessage,
    });
  } catch (error: any) {
    console.error("sendMessage error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to send message",
    });
  }
};

export const getConversations = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const conversations = await Conversation.find({
      participants: userId,
    })
      .populate("participants", "username avatar displayName")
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
    console.error("getConversations error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch conversations" });
  }
};

export const getMessages = async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { conversationId } = req.params;
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const conversation = await Conversation.findById(conversationId);
    if (!conversation || !conversation.participants.includes(userId as any)) {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const messages = await Message.find({ conversation: conversationId })
      .populate("sender", "username avatar displayName")
      .sort({ createdAt: 1 });

    await Message.updateMany(
      { conversation: conversationId, sender: { $ne: userId }, isRead: false },
      { $set: { isRead: true } },
    );

    return res.json({
      success: true,
      data: messages,
    });
  } catch (error: any) {
    console.error("getMessages error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to fetch messages" });
  }
};
