import mongoose from "mongoose";
import { client } from "../config/algolia";
import Property from "../models/Property";
import dotenv from "dotenv";

dotenv.config();

const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);

const MONGO_URI = process.env.MONGO_URI!;

async function syncAlgolia() {
  try {
    console.log(" Starting Algolia sync...");

    await mongoose.connect(MONGO_URI);
    console.log(" MongoDB connected");

    const properties = await Property.find();

    if (!properties.length) {
      console.log("No properties found");
      return;
    }

    console.log(`Found ${properties.length} properties`);

    const objects = properties.map((p) => ({
      objectID: p._id.toString(),
      title: p.title,
      description: p.description,
      location: p.location,
      price: p.price,
      features: p.features,
      bedrooms: p.bedrooms,
      bathrooms: p.bathrooms,
      status: p.status,
    }));

    await client.saveObjects({
      indexName: "properties",
      objects,
    });

    console.log("Algolia sync completed successfully!");
  } catch (error) {
    console.error("Sync failed:", error);
  } finally {
    await mongoose.disconnect();
    console.log(" MongoDB disconnected");
  }
}

syncAlgolia();
