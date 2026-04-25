import { Response } from "express";
import Property from "../models/Property";
import { AuthenticatedRequest } from "../types/auth.types";
import { client } from "../config/algolia";
import { v2 as cloudinary } from "cloudinary";
import { sendPropertyStatusEmail } from "../utils/emailService";

export const getAllPropertiesAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { status, page = 1, limit = 10, search } = req.query;

    const query: any = {};

    if (
      status &&
      ["pending", "verified", "rejected", "draft"].includes(status as string)
    ) {
      query.status = status;
    }

    if (search) {
      query.$or = [
        { title: { $regex: search, $options: "i" } },
        { location: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }

    const skip = (Number(page) - 1) * Number(limit);

    const properties = await Property.find(query)
      .populate("owner", "username email displayName businessName avatar role")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit));

    const total = await Property.countDocuments(query);

    res.status(200).json({
      success: true,
      count: properties.length,
      total,
      totalPages: Math.ceil(total / Number(limit)),
      currentPage: Number(page),
      data: properties,
    });
  } catch (error: any) {
    console.error("getAllPropertiesAdmin error:", error);
    res.status(500).json({
      success: false,
      message: "Server error while fetching properties",
    });
  }
};

export const getPropertyByIdAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const property = await Property.findById(req.params.id).populate(
      "owner",
      "username email displayName businessName phone avatar role",
    );

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Property not found",
      });
    }

    res.status(200).json({
      success: true,
      data: property,
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};

export const updatePropertyStatus = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { status, rejectionReason } = req.body;

    if (!["verified", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status. Allowed: 'verified' or 'rejected'",
      });
    }

    if (status === "rejected" && !rejectionReason) {
      return res.status(400).json({
        success: false,
        message: "Rejection reason is required when rejecting a property",
      });
    }

    const property = await Property.findByIdAndUpdate(
      req.params.id,
      {
        status,
        ...(status === "rejected" && { rejectionReason }),
      },
      { new: true, runValidators: true },
    ).populate("owner", "username email displayName businessName");

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Property not found",
      });
    }

    const owner = property.owner as any;
    if (owner && owner.email) {
      sendPropertyStatusEmail(
        owner.email,
        owner.displayName || owner.businessName || owner.username,
        property.title,
        status as "verified" | "rejected",
        rejectionReason,
      );
    }

    try {
      await client.saveObject({
        indexName: "properties",
        body: {
          objectID: property._id.toString(),
          title: property.title,
          description: property.description,
          location: property.location,
          price: property.price,
          features: property.features,
          bedrooms: property.bedrooms,
          bathrooms: property.bathrooms,
          status: property.status,
        },
      });
    } catch (algoliaErr) {
      console.error("Algolia update failed:", algoliaErr);
    }

    res.status(200).json({
      success: true,
      message: `Property has been ${status}`,
      data: property,
    });
  } catch (error: any) {
    console.error("updatePropertyStatus error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to update property status",
    });
  }
};

export const deletePropertyAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const property = await Property.findById(req.params.id);

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Property not found",
      });
    }

    if (property.images && property.images.length > 0) {
      const publicIds = property.images.map((img) => img.publicId);
      await cloudinary.api
        .delete_resources(publicIds, { resource_type: "image" })
        .catch((err) => console.warn("Cloudinary delete failed:", err));
    }

    await Property.findByIdAndDelete(req.params.id);

    try {
      await client.deleteObject({
        indexName: "properties",
        objectID: req.params.id as string,
      });
    } catch (err) {
      console.error("Algolia delete failed:", err);
    }

    res.status(200).json({
      success: true,
      message: "Property deleted successfully by admin",
    });
  } catch (error: any) {
    console.error("deletePropertyAdmin error:", error);
    res.status(500).json({
      success: false,
      message: "Server error while deleting property",
    });
  }
};

export const getPropertyStats = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const totalProperties = await Property.countDocuments();
    const pending = await Property.countDocuments({ status: "pending" });
    const verified = await Property.countDocuments({ status: "verified" });
    const rejected = await Property.countDocuments({ status: "rejected" });

    res.status(200).json({
      success: true,
      data: {
        totalProperties,
        pending,
        verified,
        rejected,
        pendingPercentage: totalProperties
          ? Math.round((pending / totalProperties) * 100)
          : 0,
      },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch property statistics",
    });
  }
};
