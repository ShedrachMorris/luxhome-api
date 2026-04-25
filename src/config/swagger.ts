import swaggerJSDoc from "swagger-jsdoc";

const DEV_URL = process.env.DEV_URL || "http://localhost:1500";
const PROD_URL = process.env.PROD_URL || "https://luxhome-api.onrender.com";

const options: swaggerJSDoc.Options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "LuxHome API",
      version: "1.0.0",
      description: "API documentation for LuxHome real estate platform",
    },

    servers: [
      {
        url: DEV_URL,
        description: "Development Server",
      },
      {
        url: PROD_URL,
        description: "Production Server",
      },
    ],

    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },

      schemas: {
        Property: {
          type: "object",
          properties: {
            id: { type: "string", description: "Unique property ID" },
            title: { type: "string", description: "Title of the property" },
            description: {
              type: "string",
              description: "Full description of the property",
            },
            location: {
              type: "string",
              description: "Property location (address or area)",
            },
            coordinates: {
              type: "object",
              description: "Geo coordinates of the property",
              properties: {
                type: { type: "string", example: "Point" },
                coordinates: {
                  type: "array",
                  items: { type: "number" },
                  example: [3.3958, 6.4531],
                },
              },
            },
            bedrooms: { type: "number", description: "Number of bedrooms" },
            bathrooms: { type: "number", description: "Number of bathrooms" },
            maxGuests: {
              type: "number",
              description: "Maximum number of guests allowed",
            },
            squareFeet: {
              type: "number",
              description: "Size of the property in square feet",
            },
            price: { type: "number", description: "Rental price" },
            features: {
              type: "array",
              description: "List of features (max 5)",
              items: { type: "string" },
              example: ["wifi", "pool", "parking"],
            },
            images: {
              type: "array",
              description: "List of property images",
              items: {
                type: "object",
                properties: {
                  url: { type: "string", description: "Image URL" },
                  publicId: {
                    type: "string",
                    description: "Cloudinary public ID",
                  },
                },
              },
            },
            owner: {
              type: "object",
              description: "Property owner information",
              properties: {
                id: { type: "string" },
                displayName: { type: "string" },
                businessName: { type: "string" },
                avatar: { type: "string" },
              },
            },
            status: {
              type: "string",
              description: "Property status",
              example: "pending",
            },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
          },
          required: [
            "id",
            "title",
            "description",
            "location",
            "price",
            "features",
            "images",
          ],
        },
      },
    },
  },

  apis: ["./dist/routes/*.js", "./dist/controllers/*.js", "./src/routes/*.ts"],
};

const swaggerSpec = swaggerJSDoc(options);

export default swaggerSpec;
