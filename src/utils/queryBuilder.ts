export const buildSearchQuery = (query: any) => {
  const filters: any = {
    status: "verified", 
  };


  if (query.keyword) {
    filters.$text = { $search: query.keyword };
  }

 
  if (query.location) {
    filters.location = { $regex: query.location, $options: "i" };
  }

  
  if (query.minPrice || query.maxPrice) {
    filters.price = {};
    if (query.minPrice) filters.price.$gte = Number(query.minPrice);
    if (query.maxPrice) filters.price.$lte = Number(query.maxPrice);
  }


  if (query.features) {
    const featuresArray = query.features.split(",");
    filters.features = { $all: featuresArray };
  }


  if (query.minLat && query.maxLat && query.minLng && query.maxLng) {
    filters.coordinates = {
      $geoWithin: {
        $box: [
          [Number(query.minLng), Number(query.minLat)],
          [Number(query.maxLng), Number(query.maxLat)],
        ],
      },
    };
  }

  return filters;
};