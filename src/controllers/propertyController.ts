import { Request, Response } from "express";
import Property from "../models/Property";
import User from "../models/User";
import fetch from "node-fetch";
import { v2 as cloudinary } from "cloudinary";
import { Readable } from "stream";
import mongoose, { Schema, Document, Model, Types } from "mongoose";
import { client } from "../config/algolia";
import { clearCacheByPattern } from "../utils/cache";

const MAPBOX_ACCESS_TOKEN = process.env.MAPBOX_ACCESS_TOKEN;

if (!MAPBOX_ACCESS_TOKEN) {
  console.error("MAPBOX_ACCESS_TOKEN is missing in environment variables");
}

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    role: "renter" | "host" | "admin" | null;
  };
}

async function geocodeAddress(
  address: string,
): Promise<[number, number] | null> {
  if (!MAPBOX_ACCESS_TOKEN) return null;

  try {
    const encoded = encodeURIComponent(address);
    const url = `https://api.mapbox.com/search/geocode/v6/forward?q=${encoded}&limit=1&access_token=${MAPBOX_ACCESS_TOKEN}`;

    const res = await fetch(url);
    if (!res.ok) throw new Error(`Mapbox HTTP ${res.status}`);

    const data = (await res.json()) as any;
    const feature = data?.features?.[0];

    if (!feature?.geometry?.coordinates) return null;

    const [lng, lat] = feature.geometry.coordinates;
    return [lng, lat];
  } catch (err) {
    console.error("Geocoding failed:", err);
    return null;
  }
}

async function uploadBufferToCloudinary(
  buffer: Buffer,
  originalname: string,
): Promise<{ url: string; publicId: string } | null> {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "luxhomes/properties",
        resource_type: "image",
        public_id: `property-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        format: originalname.split(".").pop() || "jpg",
      },
      (error, result) => {
        if (error) {
          console.error("Cloudinary stream error:", error);
          return reject(error);
        }
        resolve({
          url: result!.secure_url,
          publicId: result!.public_id,
        });
      },
    );

    const readable = Readable.from(buffer);
    readable.pipe(uploadStream);
  });
}

export const createProperty = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    if (!req.user) {
      return res
        .status(401)
        .json({ success: false, message: "Not authenticated" });
    }

    let userRole = req.user.role;

    if (userRole !== "host" && userRole !== "admin") {
      const dbUser = await User.findById(req.user.id);
      if (dbUser) {
        userRole = dbUser.role as any;
      }
    }

    if (userRole !== "host" && userRole !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Only hosts and admins can create listings",
      });
    }

    const {
      title,
      description,
      location,
      bedrooms,
      bathrooms,
      maxGuests,
      squareFeet,
      price,
      features,
    } = req.body;

    let parsedFeatures: string[] = [];
    if (features) {
      try {
        parsedFeatures = JSON.parse(features);
      } catch {
        parsedFeatures = features
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean);
      }
    }

    if (
      !title ||
      !description ||
      !location ||
      !price ||
      parsedFeatures.length > 5
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Title, description, location, price required. Max 5 features.",
      });
    }

    const files = req.files as Express.Multer.File[] | undefined;
    const images: { url: string; publicId: string }[] = [];

    if (!files || files.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "At least one image is required" });
    }

    for (const file of files) {
      const uploaded = await uploadBufferToCloudinary(
        file.buffer,
        file.originalname,
      );
      if (uploaded) {
        images.push(uploaded);
      } else {
        console.warn(`Failed to upload ${file.originalname}`);
      }
    }

    if (images.length === 0) {
      return res
        .status(500)
        .json({ success: false, message: "All image uploads failed" });
    }

    const coords = await geocodeAddress(location);

    const property = new Property({
      title,
      description,
      location,
      coordinates: coords ? { type: "Point", coordinates: coords } : undefined,
      bedrooms: Number(bedrooms),
      bathrooms: Number(bathrooms),
      maxGuests: Number(maxGuests),
      squareFeet: squareFeet ? Number(squareFeet) : undefined,
      price: Number(price),
      features: parsedFeatures,
      images,
      owner: req.user.id,
      status: "pending",
    });

    const saved = await property.save();
    await saved.populate("owner", "displayName businessName avatar");

    await client.saveObject({
      indexName: "properties",
      body: {
        objectID: saved._id.toString(),
        title: saved.title,
        description: saved.description,
        location: saved.location,
        price: saved.price,
        features: saved.features,
        bedrooms: saved.bedrooms,
        bathrooms: saved.bathrooms,
        status: saved.status,
      },
    });

    await clearCacheByPattern("properties*");

    return res.status(201).json({
      success: true,
      message: "Property created successfully",
      property: saved,
    });
  } catch (err: any) {
    console.error("Create property error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const updateProperty = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { id } = req.params;
    if (!req.user)
      return res.status(401).json({ success: false, message: "Unauthorized" });

    const property = await Property.findById(id);
    if (!property)
      return res
        .status(404)
        .json({ success: false, message: "Property not found" });

    if (property.owner.toString() !== req.user.id.toString()) {
      return res.status(403).json({
        success: false,
        message: "You can only edit your own listings",
      });
    }

    const updates: any = { ...req.body };

    if (updates.features) {
      try {
        updates.features = JSON.parse(updates.features);
      } catch {
        updates.features = updates.features
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean);
      }
      if (updates.features.length > 5) {
        return res
          .status(400)
          .json({ success: false, message: "Maximum 5 features allowed" });
      }
    }

    if (updates.location) {
      const newCoords = await geocodeAddress(updates.location);
      updates.coordinates = newCoords
        ? { type: "Point", coordinates: newCoords }
        : undefined;
    }

    const files = req.files as Express.Multer.File[] | undefined;
    if (files && files.length > 0) {
      const newImages: { url: string; publicId: string }[] = [];
      for (const file of files) {
        const uploaded = await uploadBufferToCloudinary(
          file.buffer,
          file.originalname,
        );
        if (uploaded) newImages.push(uploaded);
      }
      updates.images = [...(property.images || []), ...newImages];
    }

    delete updates.owner;

    const updated = await Property.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true },
    ).populate("owner", "displayName businessName avatar");

    if (updated) {
      try {
        await client.saveObject({
          indexName: "properties",
          body: {
            objectID: updated._id.toString(),
            title: updated.title,
            description: updated.description,
            location: updated.location,
            price: updated.price,
            features: updated.features,
            bedrooms: updated.bedrooms,
            bathrooms: updated.bathrooms,
            status: updated.status,
          },
        });
      } catch (err) {
        console.error("Algolia update failed:", err);
      }
    }

    await clearCacheByPattern("properties*");

    return res.json({
      success: true,
      message: "Property updated successfully",
      property: updated,
    });
  } catch (err: any) {
    console.error("Update property error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getMyProperties = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    let userRole = req.user.role;

    if (userRole !== "host" && userRole !== "admin") {
      const dbUser = await User.findById(req.user.id);
      if (dbUser) {
        userRole = dbUser.role as any;
      }
    }

    if (userRole !== "host" && userRole !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Only hosts and admins can view their own listings",
      });
    }

    const properties = await Property.find({ owner: req.user.id })
      .sort({ createdAt: -1 })
      .populate("owner", "displayName businessName avatar");

    return res.json({
      success: true,
      count: properties.length,
      properties,
    });
  } catch (err: any) {
    console.error("Get my properties error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getAllProperties = async (req: Request, res: Response) => {
  try {
    const properties = await Property.find({ status: "verified" })
      .sort({ createdAt: -1 })
      .populate("owner", "displayName businessName avatar");

    return res.json({
      success: true,
      count: properties.length,
      properties,
    });
  } catch (err: any) {
    console.error("Get all properties error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const deleteProperty = async (
  req: AuthenticatedRequest,
  res: Response,
) => {
  try {
    const { id } = req.params;

    if (!id || Array.isArray(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid property ID",
      });
    }

    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const property = await Property.findById(id);
    if (!property) {
      return res
        .status(404)
        .json({ success: false, message: "Property not found" });
    }

    if (property.owner.toString() !== req.user.id.toString()) {
      return res.status(403).json({
        success: false,
        message: "You can only delete your own listings",
      });
    }

    if (property.images && property.images.length > 0) {
      const publicIds = property.images.map((img) => img.publicId);
      await cloudinary.api
        .delete_resources(publicIds, {
          resource_type: "image",
        })
        .catch((err) => {
          console.warn("Cloudinary delete failed:", err);
        });
    }

    await Property.findByIdAndDelete(id);

    try {
      await client.deleteObject({
        indexName: "properties",
        objectID: id,
      });
    } catch (err) {
      console.error("Algolia delete failed:", err);
    }

    await clearCacheByPattern("properties*");

    return res.json({
      success: true,
      message: "Property deleted successfully",
    });
  } catch (err: any) {
    console.error("Delete property error:", err);
    return res.status(500).json({ success: false, message: err.message });
  }
};

export const getPropertyById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id || Array.isArray(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid property ID",
      });
    }

    const property = await Property.findOne({
      _id: id,
      status: "verified",
    }).populate("owner", "displayName businessName avatar phone email");

    if (!property) {
      return res.status(404).json({
        success: false,
        message: "Property not found or not available",
      });
    }

    return res.json({
      success: true,
      property,
    });
  } catch (err: any) {
    console.error("Get property by ID error:", err);
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: err.message,
    });
  }
};
