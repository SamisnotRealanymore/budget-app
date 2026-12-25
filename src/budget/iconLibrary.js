// The app's own icon library for categories and projects: drawn for this app on a 24 by 24 grid.
//
// Each icon has two drawings. The first is the body, outlined and softly filled; the second is detail
// on top, outlined only. Both take the colour of the text around them, so they follow the category's
// colour and the theme.
//
// The words after the name are what people can search for. They also decide which icon a category gets
// until someone picks one, so a word belongs to one icon only (a test checks it).

const n = (v) => +v.toFixed(2);
/** A circle. */
const o = (x, y, r) => `M${n(x - r)} ${y}a${r} ${r} 0 1 0 ${n(2 * r)} 0a${r} ${r} 0 1 0 ${n(-2 * r)} 0z`;
/** A rectangle with round corners. */
const box = (x, y, w, h, r) =>
  `M${n(x + r)} ${y}h${n(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${n(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${n(2 * r - w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${n(2 * r - h)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
/** Small dots. */
const dots = (...at) => at.map(([x, y]) => `M${x} ${y}h.01`).join('');

/** @type {[group: string, icons: [id: string, name: string, words: string, body: string, detail?: string][]][]} */
export const LIBRARY = [
  [
    'Food and drink',
    [
      [
        'cart',
        'Groceries',
        'grocery, supermarket, food shopping, costco, walmart',
        'M6.1 7h14.4l-1.5 7.3a1.5 1.5 0 0 1-1.5 1.2H9.2a1.5 1.5 0 0 1-1.5-1.2z',
        `M3 4h2.4L6.1 7${o(9.5, 19.4, 1.1)}${o(17, 19.4, 1.1)}`,
      ],
      [
        'basket',
        'Basket',
        'market, farmers market, produce',
        'M4 10h16l-1.4 8a2 2 0 0 1-2 1.7H7.4a2 2 0 0 1-2-1.7z',
        'M8 10l3-5.5M16 10l-3-5.5M10 13.3v3M14 13.3v3',
      ],
      [
        'utensils',
        'Eating out',
        'restaurant, dining, eat, food, meal, lunch, dinner',
        'M17 13.5v-10c-2.2 1.2-3.5 3.8-3.5 7v3z',
        'M17 13.5v7M7 3.5v17M4.3 3.5V8a2.7 2.7 0 0 0 5.4 0V3.5',
      ],
      [
        'bowl',
        'Noodles',
        'takeout, take out, take-out, ramen, soup, delivery, doordash, skip the dishes, uber eats',
        'M3.5 11.5h17a8.5 8.5 0 0 1-5 7.6v.9h-7v-.9a8.5 8.5 0 0 1-5-7.6z',
        'M8.5 11.5L7 3.5M12 11.5l-1.2-8M15 11.5l5-6.5',
      ],
      [
        'coffee',
        'Coffee',
        'cafe, café, tea, espresso, starbucks',
        'M5 9h12v6.5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z',
        'M17 10.5h1.2a2.3 2.3 0 0 1 0 4.6H17M9 3.5V6M13 3.5V6',
      ],
      [
        'pizza',
        'Pizza',
        'slice',
        'M12 20.5L4 7.5c5-2.8 11-2.8 16 0z',
        `M5.7 10.2c4-1.9 8.6-1.9 12.6 0${dots([10.3, 13], [13.6, 13], [12, 16.3])}`,
      ],
      [
        'burger',
        'Burger',
        'fast food, mcdonalds',
        'M4.5 10.8c0-3.6 3.2-6.3 7.5-6.3s7.5 2.7 7.5 6.3zM5 17h14v.3a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 17.3z',
        `M4 13.9h16${dots([10, 7.6], [13.8, 7.4])}`,
      ],
      [
        'apple',
        'Fruit',
        'apple, healthy food, vegan',
        'M12 8c-1.6-1.2-6.5-1.6-6.5 4.2 0 4.2 2.8 8.3 4.8 8.3.8 0 1-.5 1.7-.5s.9.5 1.7.5c2 0 4.8-4.1 4.8-8.3C18.5 6.4 13.6 6.8 12 8z',
        'M12 8c0-2 .8-3.6 2.8-4.5',
      ],
      [
        'carrot',
        'Vegetables',
        'carrot, veggies, vegetable',
        'M14.6 9.4c2 2 1.2 4.1-1 5.7L3.8 20.2l5.1-9.8c1.6-2.2 3.7-3 5.7-1z',
        'M14.6 9.4l5-.9M14.6 9.4l.9-5M14.6 9.4l4.4-4.4M9 12.7l1.8 1.8M7 16l1.2 1.2',
      ],
      [
        'bread',
        'Bakery',
        'bread, toast, breakfast',
        'M7 5h10a3.5 3.5 0 0 1 1.5 6.6V18a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 18v-6.4A3.5 3.5 0 0 1 7 5z',
        'M10 10v4M14 10v4',
      ],
      [
        'cake',
        'Cake',
        'birthday, dessert, birthdays',
        'M4.5 12.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v7h-15z',
        'M4.5 14.5c1.9 1.6 3.1 1.6 5 0 1.9 1.6 3.1 1.6 5 0 1.9 1.6 3.1 1.6 5 0M12 10.5V7.3M12 4.2v.01M3 19.5h18',
      ],
      [
        'icecream',
        'Ice cream',
        'ice cream, gelato, treats, treat',
        'M6.5 11a5.5 5.5 0 0 1 11 0z',
        'M7.5 11L12 20.5l4.5-9.5',
      ],
      [
        'cookie',
        'Snacks',
        'cookie, snack, candy, sweets, chocolate',
        o(12, 12, 8.5),
        dots([9, 9], [14.3, 8.3], [15.6, 13.8], [10.2, 15.4], [12, 12]),
      ],
      ['wine', 'Wine', 'alcohol, liquor', 'M7.5 3.5h9l.5 5a5 5 0 0 1-10 0z', 'M12 13.5v7M8.5 20.5h7'],
      [
        'beer',
        'Beer',
        'pub, bar, brewery',
        'M5.5 9h10v9a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2z',
        'M15.5 11h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2M9 12.5v4M12 12.5v4M5.5 9a2.6 2.6 0 0 1 1.7-4.3 3.6 3.6 0 0 1 6.4 0A2.4 2.4 0 0 1 15.5 9',
      ],
      [
        'cocktail',
        'Going out',
        'cocktail, drinks, drink, nightlife, club, clubbing, night out',
        'M4.5 5.5h15L12 13z',
        'M12 13v7M8.5 20h7M15 5.5l2.5-2.5',
      ],
      [
        'pot',
        'Cooking',
        'pot, kitchen, cook, meal prep',
        'M5 10h14v6.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z',
        'M3 10h18M9.5 4v2.5M14.5 4v2.5',
      ],
    ],
  ],
  [
    'Home and bills',
    [
      [
        'home',
        'Home',
        'rent, housing, house, mortgage',
        'M5 10.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8.5l-7-6z',
        'M3 12.2l9-7.7 9 7.7M10 20v-5h4v5',
      ],
      [
        'building',
        'Apartment',
        'condo, condo fees, strata, building, property tax',
        box(5.5, 3.5, 13, 17, 1.5),
        `M10.5 20.5V17h3v3.5${dots([9, 7.5], [12, 7.5], [15, 7.5], [9, 11], [12, 11], [15, 11], [9, 14], [15, 14])}`,
      ],
      ['key', 'Key', 'keys, deposit, locksmith', o(8, 15.7, 4), 'M10.8 12.9L19.5 4.2M16 7.7l2.5 2.5'],
      [
        'bulb',
        'Utilities',
        'utility, light, lights, bulb',
        'M12 3.5a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3.5z',
        'M10 20.3h4',
      ],
      ['bolt', 'Electricity', 'electric, power, hydro, energy, bolt', 'M13 3.5L5.5 13.5h5.3l-.8 7 8-10.3h-5.5z'],
      [
        'drop',
        'Water',
        'drop, sewer',
        'M12 3.5c3.5 4 6 7 6 10.5a6 6 0 0 1-12 0c0-3.5 2.5-6.5 6-10.5z',
        'M9 14.5a3 3 0 0 0 2.6 2.7',
      ],
      [
        'flame',
        'Heating',
        'heat, natural gas, fire, flame',
        'M12 3.5c.5 3.5 5.5 5.5 5.5 10.8a5.6 5.6 0 0 1-11 0c0-2 .8-3.6 2-4.8.3 1.4 1 2.1 1.9 2.3C10 8.8 10.3 6 12 3.5z',
      ],
      [
        'thermometer',
        'Temperature',
        'thermometer, air conditioning, cooling, hvac',
        'M10 13V5.5a2 2 0 0 1 4 0V13a4.2 4.2 0 1 1-4 0z',
        'M12 9.5v7',
      ],
      ['phone', 'Phone', 'phone & internet, mobile, cell, cellphone', box(7, 3, 10, 18, 2.5), 'M11 17.8h2'],
      [
        'wifi',
        'Internet',
        'wifi, wi-fi, broadband',
        '',
        'M3.5 9.7a12.5 12.5 0 0 1 17 0M6.5 13.1a8 8 0 0 1 11 0M9.4 16.4a3.8 3.8 0 0 1 5.2 0M12 19.4h.01',
      ],
      ['tv', 'TV', 'television, cable', box(3.5, 5, 17, 11.5, 2), 'M8.5 20h7'],
      [
        'receipt',
        'Bills',
        'bill, receipt, fees, fee, invoice',
        'M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z',
        'M9.5 8h5M9.5 12h5',
      ],
      [
        'calendar',
        'Calendar',
        'monthly, yearly, annual, date',
        box(4, 5.5, 16, 15, 2.5),
        `M4 10h16M8.5 3.5v4M15.5 3.5v4${dots([8.5, 14], [12, 14], [15.5, 14], [8.5, 17], [12, 17])}`,
      ],
      [
        'repeat',
        'Subscriptions',
        'subscription, membership, memberships, repeat, recurring',
        '',
        'M4.5 11.5V10A3.5 3.5 0 0 1 8 6.5h11M16 3.5l3 3-3 3M19.5 12.5V14a3.5 3.5 0 0 1-3.5 3.5H5M8 20.5l-3-3 3-3',
      ],
      [
        'shield',
        'Insurance',
        'shield, protection, warranty',
        'M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z',
        'M9 12l2.2 2.2 4-4.2',
      ],
      ['lock', 'Security', 'lock, alarm, password', box(5, 11, 14, 9.5, 2), 'M8 11V8a4 4 0 0 1 8 0v3M12 14.7v2'],
      [
        'wrench',
        'Repairs',
        'repair, maintenance, upkeep, fix, wrench, plumber',
        'M14.9 4.2a5 5 0 0 0-5.7 6.8L4 16.2A2.7 2.7 0 0 0 7.8 20l5.2-5.2a5 5 0 0 0 6.8-5.7l-3 3-3.2-.8-.8-3.2z',
      ],
      [
        'hammer',
        'Renovation',
        'hammer, reno, renovations, tools, diy',
        box(5, 4.5, 11, 5.5, 1.2),
        'M10.5 10v10.5M16 7.2h3.5',
      ],
      [
        'roller',
        'Decorating',
        'paint, decor, decorating, roller',
        `${box(4, 4, 13, 5, 1.5)}${box(10, 14.5, 3, 6, 1)}`,
        'M17 6.5h3v5h-8.5v3',
      ],
      [
        'sofa',
        'Furniture',
        'sofa, couch, ikea',
        'M6 10.8V8a2.5 2.5 0 0 1 2.5-2.5h7A2.5 2.5 0 0 1 18 8v2.8a1.8 1.8 0 0 1 2.5 1.7v5h-17v-5A1.8 1.8 0 0 1 6 10.8z',
        'M6 10.8c.6.3 1 1 1 1.7V14h10v-1.5c0-.7.4-1.4 1-1.7M6 17.5V20M18 17.5V20',
      ],
      [
        'bed',
        'Bedroom',
        'bed, sleep, bedding, mattress',
        'M5.5 11h13a2 2 0 0 1 2 2v4.5h-17V13a2 2 0 0 1 2-2z',
        'M3.5 17.5V20M20.5 17.5V20M5.5 11V7A1.5 1.5 0 0 1 7 5.5h10A1.5 1.5 0 0 1 18.5 7v4M9 11V9h6v2',
      ],
      [
        'bath',
        'Bathroom',
        'bath, toiletries, shower, soap',
        'M3.5 12h17v2a5 5 0 0 1-5 5h-7a5 5 0 0 1-5-5z',
        'M6.5 12V6a2.2 2.2 0 0 1 4.3-.6M7.5 19l-.8 1.6M16.5 19l.8 1.6',
      ],
      ['lamp', 'Lamp', 'lighting, homeware', 'M8.5 4h7l3 8h-13z', 'M12 12v8M8.5 20h7'],
      [
        'plant',
        'Plants',
        'plant, houseplant',
        'M7.5 15h9l-1 5.5h-7zM12 11c0-3.5 2-5.5 6-5.5 0 3.7-2 5.7-6 5.5zM12 13c0-2.7-1.8-4.5-5.5-4.5 0 3.2 1.8 4.7 5.5 4.5z',
        'M12 15v-4',
      ],
      [
        'washer',
        'Laundry',
        'washer, washing, dry cleaning, dry cleaner',
        box(5, 3.5, 14, 17, 2),
        `${o(12, 13.2, 3.8)}${dots([8.2, 6.8], [11, 6.8])}`,
      ],
      [
        'broom',
        'Household',
        'cleaning, cleaner, broom, chores, home supplies',
        'M8.7 11.5h6.6l2.2 9h-11z',
        'M12 3.5v8M10.5 16.8v3.7M13.5 16.8v3.7',
      ],
      [
        'bin',
        'Garbage',
        'bin, waste, recycling, trash',
        'M6 8h12l-1 11a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19z',
        'M4.5 8h15M9.5 8V4.8h5V8',
      ],
      [
        'box',
        'Moving and storage',
        'box, moving, storage, storage unit, shipping, package, amazon',
        'M4 8l8-4 8 4v8.5l-8 4-8-4z',
        'M4 8l8 4 8-4M12 12v8.5',
      ],
    ],
  ],
  [
    'Getting around',
    [
      [
        'bus',
        'Transit',
        'bus, transport, transportation, transit pass, public transit, commute',
        box(5, 4, 14, 14, 2.5),
        `M5 11.5h14M7.8 18v2.2M16.2 18v2.2${dots([8.5, 14.8], [15.5, 14.8])}`,
      ],
      [
        'car',
        'Car',
        'vehicle, auto, automobile, truck, car payment',
        'M4 12l1.8-4.8A2 2 0 0 1 7.7 6h8.6a2 2 0 0 1 1.9 1.2L20 12v5.5H4z',
        `M4 12h16M6 17.5v2M18 17.5v2${dots([7.5, 14.8], [16.5, 14.8])}`,
      ],
      [
        'taxi',
        'Taxi',
        'uber, lyft, cab, ride, rideshare',
        'M4 13l1.8-4a2 2 0 0 1 1.9-1.2h8.6A2 2 0 0 1 18.2 9l1.8 4v5H4z',
        `M9.5 7.8l.6-3h3.8l.6 3M4 13h16M6 18v2M18 18v2${dots([7.5, 15.5], [16.5, 15.5])}`,
      ],
      [
        'train',
        'Train',
        'subway, metro, rail, lrt',
        'M6 7a3.5 3.5 0 0 1 3.5-3.5h5A3.5 3.5 0 0 1 18 7v7a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z',
        `M6 10.5h12M9 17l-2 3.5M15 17l2 3.5${dots([9.3, 13.8], [14.7, 13.8])}`,
      ],
      [
        'bike',
        'Bike',
        'bicycle, cycling, biking',
        `${o(5.8, 16, 3.3)}${o(18.2, 16, 3.3)}`,
        'M5.8 16L9 9h6.3l2.9 7M9 9l3 7H5.8M15.3 9L12 16M7.5 9h3M15.3 9l-.8-2.7h2.3',
      ],
      [
        'fuel',
        'Gas',
        'fuel, petrol, gas station, gasoline, charging',
        box(5, 4, 9, 16.5, 2),
        'M5 10.5h9M14 13h1.2a1.5 1.5 0 0 1 1.5 1.5v2a1.6 1.6 0 0 0 3.2 0V9l-3-3M3.5 20.5h12',
      ],
      ['parking', 'Parking', 'park, tolls, toll', box(4, 4, 16, 16, 4), 'M10 16.5v-9h3a2.8 2.8 0 0 1 0 5.6h-3'],
      [
        'plane',
        'Travel',
        'flight, flights, trip, vacation, holiday, holidays, airfare, plane',
        'M10.2 9.2V5.3a1.8 1.8 0 0 1 3.6 0v3.9l6.7 4v2.3l-6.7-2v3.7l2 1.6v1.7L12 19.6l-3.8.9v-1.7l2-1.6v-3.7l-6.7 2v-2.3z',
      ],
      [
        'suitcase',
        'Luggage',
        'suitcase, hotel, hotels, airbnb, accommodation',
        box(4, 7.5, 16, 12.5, 2.5),
        'M9 7.5v-2A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2M8.5 7.5V20M15.5 7.5V20',
      ],
      [
        'pin',
        'Place',
        'pin, map, location, errands',
        'M12 20.5C8 16.3 5.5 13.5 5.5 10a6.5 6.5 0 0 1 13 0c0 3.5-2.5 6.3-6.5 10.5z',
        o(12, 10, 2.3),
      ],
      ['compass', 'Adventure', 'compass, explore, sightseeing', o(12, 12, 8.5), 'M15.7 8.3l-2.2 5.2-5.2 2.2 2.2-5.2z'],
      [
        'globe',
        'World',
        'globe, abroad, international, visa fees, immigration',
        o(12, 12, 8.5),
        'M3.5 12h17M12 3.5c2.5 2.4 3.6 5.2 3.6 8.5s-1.1 6.1-3.6 8.5c-2.5-2.4-3.6-5.2-3.6-8.5S9.5 5.9 12 3.5z',
      ],
      ['boat', 'Boat', 'sailing, ferry, cruise', 'M3.5 14.5h17l-2.3 5H5.8zM12 11.5v-8l6 8z', 'M12 14.5v-11'],
      [
        'beach',
        'Beach',
        'summer, resort',
        'M4 12a8 8 0 0 1 16 0z',
        'M12 12v8.5M3.5 20.5h17M12 4c-2 2-3 4.5-3 8M12 4c2 2 3 4.5 3 8',
      ],
      [
        'tent',
        'Camping',
        'camp, tent, outdoors',
        'M12 5L3.5 19.5h17z',
        'M12 12.5l-3.5 7h7zM12 5l1.2-1.7M12 5l-1.2-1.7',
      ],
      [
        'mountain',
        'Hiking',
        'hike, mountain, ski, skiing, snowboard',
        'M3 19.5l6.5-12.5 4 7.5 2-3 5.5 8z',
        'M7.2 11.5l2.3 1.7 2.2-2',
      ],
    ],
  ],
  [
    'Shopping and style',
    [
      ['bag', 'Shopping', 'shop, bag, mall, online shopping', 'M5.5 8h13l1 12.5h-15z', 'M9 11V7a3 3 0 0 1 6 0v4'],
      [
        'shirt',
        'Clothes',
        'clothing, shirt, apparel, wardrobe',
        'M8.5 4L3.5 7l1.8 4 2.2-1v10h9V10l2.2 1 1.8-4-5-3a3.5 3.5 0 0 1-7 0z',
      ],
      ['dress', 'Dress', 'fashion, outfit', 'M9 3.5l1.3 2.5h3.4L15 3.5V7l-1 3.5 4 10H6l4-10L9 7z', 'M10 10.5h4'],
      [
        'shoe',
        'Shoes',
        'shoe, sneakers, boots',
        'M3.5 8.5c1.5 1 3.5 1 5-.5l5 4.5 5 1.2a2.5 2.5 0 0 1 2 2.4V18.5h-17z',
        'M3.5 15.5h16.8M10.5 9.8l-1.4 1.5M12.7 11.8l-1.4 1.5',
      ],
      [
        'glasses',
        'Glasses',
        'eyewear, sunglasses, contacts',
        `${o(7, 14.5, 3.5)}${o(17, 14.5, 3.5)}`,
        'M10.5 14a2 2 0 0 1 3 0M3.6 13.5L5.5 7M20.4 13.5L18.5 7',
      ],
      [
        'watch',
        'Watch',
        'accessories, accessory',
        o(12, 12, 5.5),
        'M9 7.2l.7-3.7h4.6l.7 3.7M9 16.8l.7 3.7h4.6l.7-3.7M12 9.5V12l1.5 1.2',
      ],
      [
        'gem',
        'Jewellery',
        'jewelry, gem, diamond, luxury',
        'M7.5 4.5h9l4 5L12 20 3.5 9.5z',
        'M3.5 9.5h17M9 9.5L12 20l3-10.5-3-5z',
      ],
      [
        'gift',
        'Gifts',
        'gift, present, presents, christmas',
        `${box(5, 11, 14, 9.5, 1.5)}${box(3.5, 7.5, 17, 3.5, 1)}`,
        'M12 7.5v13M12 7.5c-2 0-4.5-.7-4.5-2.5a1.7 1.7 0 0 1 1.8-1.7C11 3.3 12 5.5 12 7.5zM12 7.5c2 0 4.5-.7 4.5-2.5a1.7 1.7 0 0 0-1.8-1.7C13 3.3 12 5.5 12 7.5z',
      ],
      [
        'tag',
        'Tag',
        'sale, sales, price, label',
        'M4 5.5A1.5 1.5 0 0 1 5.5 4h6l8.4 8.4a1.5 1.5 0 0 1 0 2.1l-5.4 5.4a1.5 1.5 0 0 1-2.1 0L4 11.5z',
        dots([8.2, 8.2]),
      ],
      [
        'store',
        'Store',
        'store, convenience store, corner store',
        'M5 10.5h14V20H5z',
        'M4 9l1.5-5h13L20 9a2.7 2.7 0 0 1-5.3.5 2.7 2.7 0 0 1-5.4 0A2.7 2.7 0 0 1 4 9zM10 20v-5h4v5',
      ],
      [
        'scissors',
        'Haircut',
        'hair, barber, salon, scissors',
        `${o(6.5, 7, 2.8)}${o(6.5, 17, 2.8)}`,
        'M8.8 8.6L20 17M8.8 15.4L20 7',
      ],
      ['lipstick', 'Beauty', 'makeup, cosmetics, nails, lipstick', `${box(8, 12.5, 8, 8, 1)}M9.5 12.5V6.8l5-3.3v9z`],
      [
        'bottle',
        'Personal care',
        'skincare, perfume, self care, self-care, hygiene',
        box(6, 10, 12, 10.5, 2.5),
        `M10 10V7h4v3M10 4.5h4V7M9.5 15h5${dots([17.5, 4], [19.5, 6])}`,
      ],
    ],
  ],
  [
    'Health and wellness',
    [
      [
        'heart',
        'Health',
        'heart, wellness, love, dating',
        'M12 20C7 16.3 3.5 13 3.5 9.2A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2.2C20.5 13 17 16.3 12 20z',
      ],
      [
        'cross',
        'Medical',
        'medical, hospital, emergency, first aid',
        'M10.5 4h3A1.5 1.5 0 0 1 15 5.5V9h3.5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5H15v3.5a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 9 18.5V15H5.5A1.5 1.5 0 0 1 4 13.5v-3A1.5 1.5 0 0 1 5.5 9H9V5.5A1.5 1.5 0 0 1 10.5 4z',
      ],
      [
        'stethoscope',
        'Doctor',
        'doctor, clinic, physio, checkup',
        o(18.5, 11, 2),
        'M6 4H4.5v5a4.3 4.3 0 0 0 8.6 0V4h-1.5M8.8 13.3v2.2a4.85 4.85 0 0 0 9.7 0V13',
      ],
      [
        'pill',
        'Pharmacy',
        'pill, pills, medicine, medication, prescription, prescriptions, vitamins, supplements',
        'M5.3 18.7a4.2 4.2 0 0 1 0-6l7.4-7.4a4.2 4.2 0 0 1 6 6l-7.4 7.4a4.2 4.2 0 0 1-6 0z',
        'M9 9l6 6',
      ],
      [
        'tooth',
        'Dentist',
        'dental, tooth, teeth, orthodontist',
        'M12 6c-1.5-1.2-3-1.8-4.5-1.5C5 5 4 7.2 4.5 10c.4 2.2 1.3 3 1.6 5 .4 2.6.6 5.5 2 5.5 1.8 0 1.5-5.5 3.9-5.5s2.1 5.5 3.9 5.5c1.4 0 1.6-2.9 2-5.5.3-2 1.2-2.8 1.6-5 .5-2.8-.5-5-3-5.5-1.5-.3-3 .3-4.5 1.5z',
      ],
      [
        'eye',
        'Eye care',
        'eye, eyes, optometrist, vision, optical',
        'M2.5 12C5 7.8 8.2 6 12 6s7 1.8 9.5 6c-2.5 4.2-5.7 6-9.5 6s-7-1.8-9.5-6z',
        o(12, 12, 2.7),
      ],
      [
        'dumbbell',
        'Gym',
        'fitness, workout, exercise, training, dumbbell',
        `${box(5, 7, 3.5, 10, 1.2)}${box(15.5, 7, 3.5, 10, 1.2)}`,
        'M8.5 12h7M2.5 10v4M21.5 10v4',
      ],
      ['pulse', 'Activity', 'pulse, running, cardio', '', 'M3 12.5h4l2.5-6.5 4.5 12 2.5-5.5H21'],
      [
        'lotus',
        'Yoga',
        'lotus, meditation, spa, massage',
        'M12 5c2.5 2.3 3.7 4.8 3.7 7.5 0 2.5-1.2 4.5-3.7 6-2.5-1.5-3.7-3.5-3.7-6C8.3 9.8 9.5 7.3 12 5z',
        'M8.5 10.7C6.8 9.7 5 9.3 3 9.5c0 5 3.5 8.7 9 9 5.5-.3 9-4 9-9-2-.2-3.8.2-5.5 1.2',
      ],
      [
        'smile',
        'Therapy',
        'therapist, counselling, counseling, mental health, smile, happy, fun money',
        o(12, 12, 8.5),
        `M8.3 14a4.4 4.4 0 0 0 7.4 0${dots([9, 9.5], [15, 9.5])}`,
      ],
      ['moon', 'Night', 'moon, rest', 'M19.5 14A8 8 0 0 1 10 4.5a8 8 0 1 0 9.5 9.5z'],
      [
        'cigarette',
        'Smoking',
        'cigarette, cigarettes, tobacco, vape, vaping, cannabis, weed',
        box(3.5, 14, 13, 4.5, 1),
        'M12.5 14v4.5M19.5 14v4.5M19.5 11c0-2.5-3-1.5-3-4.5',
      ],
    ],
  ],
  [
    'Fun and hobbies',
    [
      [
        'film',
        'Movies',
        'entertainment, movie, cinema, film, theatre, theater',
        box(3.5, 10, 17, 10, 2),
        'M3.9 10l-.7-3.2L18.8 3.5l.7 3.2zM8.3 5.8l2 2.8M13.3 4.7l2 2.8',
      ],
      [
        'play',
        'Streaming',
        'stream, netflix, youtube, video, videos, disney',
        box(3.5, 5, 17, 14, 3),
        'M10.3 9v6l5-3z',
      ],
      [
        'music',
        'Music',
        'song, spotify, album, concert, concerts, ep',
        `${o(7.5, 17, 3)}${o(16.5, 15, 3)}`,
        'M10.5 17V6.2l9-2V15',
      ],
      [
        'headphones',
        'Audio',
        'headphones, podcast, podcasts',
        `${box(3.5, 13.5, 4.5, 6.5, 1.8)}${box(16, 13.5, 4.5, 6.5, 1.8)}`,
        'M4 15v-2.5a8 8 0 0 1 16 0V15',
      ],
      [
        'mic',
        'Recording',
        'mic, microphone, studio, karaoke',
        box(9, 3, 6, 11.5, 3),
        'M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6',
      ],
      [
        'guitar',
        'Instruments',
        'guitar, instrument, band, music lessons, music gear',
        'M11 10.2c-1.8-1.5-4-.8-4.6 1-2.5.4-3.9 2.6-3.2 5.1.6 2 2.4 3.8 4.4 4.4 2.5.7 4.7-.7 5.1-3.2 1.8-.6 2.5-2.8 1-4.6z',
        `M9.8 14.2L19 5M17.5 3.5l3 3`,
      ],
      [
        'gamepad',
        'Games',
        'game, gaming, video games, playstation, xbox, nintendo, steam',
        'M8 7.5h8a5 5 0 0 1 4.9 4.2l.6 4a2.6 2.6 0 0 1-4.6 2L15.5 16h-7l-1.4 1.7a2.6 2.6 0 0 1-4.6-2l.6-4A5 5 0 0 1 8 7.5z',
        `M8 10.2v3M6.5 11.7h3${dots([15, 10.7], [17, 12.7])}`,
      ],
      [
        'dice',
        'Board games',
        'dice, casino, lottery, gambling',
        box(4, 4, 16, 16, 3.5),
        dots([8.5, 8.5], [15.5, 8.5], [12, 12], [8.5, 15.5], [15.5, 15.5]),
      ],
      ['puzzle', 'Hobbies', 'hobby, puzzle, lego', 'M5 8.5h3.5a2.3 2.3 0 1 1 4.5 0h4V12a2.3 2.3 0 1 1 0 4.5v4H5z'],
      [
        'camera',
        'Photography',
        'camera, photo, photos',
        'M4.5 8H7l1.6-2.5h6.8L17 8h2.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-8A1.5 1.5 0 0 1 4.5 8z',
        o(12, 13.2, 3.2),
      ],
      [
        'palette',
        'Art',
        'palette, painting, art supplies, crafts, craft, creative, design',
        'M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.9-.9 1.6-2-.4-1.5.4-2.6 2-2.6h1.9a3 3 0 0 0 3-3c0-5.4-3.8-9.4-8.5-9.4z',
        dots([7.8, 12.5], [9.5, 8.3], [14.5, 8]),
      ],
      [
        'book',
        'Books',
        'book, reading, books & supplies, kindle, magazine',
        'M12 6.5C10 5 7 4.5 3.5 4.8v13.5c3.5-.3 6.5.2 8.5 1.7 2-1.5 5-2 8.5-1.7V4.8C17 4.5 14 5 12 6.5z',
        'M12 6.5V20',
      ],
      [
        'ball',
        'Sports',
        'sport, ball, basketball, soccer, hockey, league',
        o(12, 12, 8.5),
        'M12 3.5v17M3.5 12h17M6 6c3.2 3.3 3.2 8.7 0 12M18 6c-3.2 3.3-3.2 8.7 0 12',
      ],
      [
        'trophy',
        'Trophy',
        'win, prize, competition, reward, rewards',
        'M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0z',
        'M7.5 5.5h-3c0 3 1 4.8 3.3 5.2M16.5 5.5h3c0 3-1 4.8-3.3 5.2M12 14v3.5M8.5 20.5c0-2 1.2-3 3.5-3s3.5 1 3.5 3z',
      ],
      [
        'ticket',
        'Events',
        'ticket, tickets, event, festival, show, shows',
        'M4 7h16v3.2a1.8 1.8 0 0 0 0 3.6V17H4v-3.2a1.8 1.8 0 0 0 0-3.6z',
        'M14 7v1.8M14 11.1v1.8M14 15.2V17',
      ],
      [
        'party',
        'Party',
        'parties, celebration, celebrations, new year',
        'M4 20l4-10.5 6.5 6.5z',
        `M13 10.5c.2-2 1.2-3 3-3M11.5 3.5c1.2 1 1.3 2.5.3 4M15.5 14c1.8-1 3.6-.8 5 .5${dots([17.5, 3.8], [20.5, 9])}`,
      ],
      [
        'balloon',
        'Balloon',
        'kids party, fair',
        'M12 3c3.3 0 6 2.7 6 6.3 0 3.7-3 7.2-6 7.2s-6-3.5-6-7.2C6 5.7 8.7 3 12 3z',
        'M12 16.5c-1.5 1.5 1.5 3 0 4.5M14.5 7.5a2.5 2.5 0 0 0-1.7-1.5',
      ],
      [
        'tulip',
        'Flowers',
        'flower, garden, gardening, tulip',
        'M7 5l2.5 2L12 4l2.5 3L17 5v4a5 5 0 0 1-10 0z',
        'M12 14v6.5M12 20c-3 0-5-1.2-5.5-4M12 20c3 0 5-1.2 5.5-4',
      ],
    ],
  ],
  [
    'People and pets',
    [
      [
        'paw',
        'Pets',
        'pet, paw, dog, vet, pet food, puppy',
        `M12 12c-2.6 0-5 2.8-5 5.2 0 1.6 1.2 2.6 2.6 2.6 1 0 1.5-.5 2.4-.5s1.4.5 2.4.5c1.4 0 2.6-1 2.6-2.6 0-2.4-2.4-5.2-5-5.2z${o(5.3, 11.3, 1.6)}${o(9, 6.6, 1.7)}${o(15, 6.6, 1.7)}${o(18.7, 11.3, 1.6)}`,
      ],
      [
        'cat',
        'Cat',
        'kitten, cat food',
        'M5 4.5L8.5 7.3a10 10 0 0 1 7 0L19 4.5V13a7 7 0 0 1-14 0z',
        `M11 15.3l1 .8 1-.8${dots([9.3, 12], [14.7, 12])}`,
      ],
      [
        'fish',
        'Fish',
        'fishing, aquarium, seafood, sushi',
        'M3.5 12c2.8-4.2 8.5-6.5 13-1.3L20.5 7.5v9l-4-3.2C12 18.5 6.3 16.2 3.5 12z',
        dots([8, 11]),
      ],
      [
        'bear',
        'Kids',
        'kid, child, children, toys, toy, bear, allowance',
        `${o(12, 13.5, 6.5)}M6.4 10.2A2.7 2.7 0 1 1 9.8 7.4zM17.6 10.2A2.7 2.7 0 1 0 14.2 7.4z`,
        `M11 15.7l1 .7 1-.7${dots([9.7, 12.5], [14.3, 12.5])}`,
      ],
      [
        'stroller',
        'Baby',
        'stroller, diapers, childcare, daycare, babysitter',
        'M5 11.5h14.5a6 6 0 0 1-6 5.5H11a6 6 0 0 1-6-5.5zM12.5 4a7 7 0 0 1 7 7.5h-7z',
        `M5 11.5L3.9 8H2.5${o(9, 19.7, 1.1)}${o(15.5, 19.7, 1.1)}`,
      ],
      [
        'person',
        'Person',
        'me, myself, personal, parent, parents, partner',
        `${o(12, 8, 3.8)}M4.5 20c0-4 3-6.5 7.5-6.5s7.5 2.5 7.5 6.5z`,
      ],
      [
        'people',
        'Family and friends',
        'family, friends, friend, people, shared, roommate, roommates, lent to others, team',
        `${o(9, 8, 3.2)}M3 19.5c0-3.6 2.4-6 6-6s6 2.4 6 6z`,
        'M15.5 5a3.2 3.2 0 0 1 0 6M17.5 14c2.2.7 3.5 2.6 3.5 5.5',
      ],
      [
        'give',
        'Donations',
        'donation, charity, giving, give, tithe, zakat',
        'M12 11.2C9.3 9.3 7.7 7.7 7.7 5.9A2.2 2.2 0 0 1 12 5a2.2 2.2 0 0 1 4.3.9c0 1.8-1.6 3.4-4.3 5.3z',
        'M3.5 14.5h3l2.5-1h4.5a1.6 1.6 0 0 1 0 3.2H11M14.5 16l4-2a1.6 1.6 0 0 1 1.6 2.8L14 20.5l-4.5-.8-3 .3h-3',
      ],
      ['rings', 'Wedding', 'ring, rings, engagement, anniversary', o(12, 15, 5.5), 'M9.5 3.5h5L16 6l-4 3.5L8 6z'],
      [
        'candle',
        'Candle',
        'religion, church, faith, memorial',
        box(8.5, 10.5, 7, 10, 1.2),
        'M12 10.5V8.7M12 3c1.7 1.8 1.7 4.2 0 4.2S10.3 4.8 12 3z',
      ],
    ],
  ],
  [
    'School and work',
    [
      [
        'gradcap',
        'School',
        'tuition, student, university, college, education, course, courses, class, classes, school fees',
        'M12 5L2.5 9.5 12 14l9.5-4.5z',
        'M6.5 11.5V16c1.5 1.4 3.3 2 5.5 2s4-.6 5.5-2v-4.5M21.5 9.5V15',
      ],
      [
        'backpack',
        'School supplies',
        'backpack, supplies',
        'M6 10.5a6 6 0 0 1 12 0v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z',
        'M9.5 5V3.5h5V5M6 14h12M10 14v2.2M9.5 9.5h5',
      ],
      [
        'pencil',
        'Writing',
        'pencil, pen, stationery',
        'M4 20l1-4.5 11-11a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z',
        'M14 6.5l3.5 3.5',
      ],
      [
        'briefcase',
        'Work',
        'briefcase, business, job, office, work expenses, freelance',
        box(3.5, 7.5, 17, 12.5, 2.5),
        'M8.5 7.5V6A1.5 1.5 0 0 1 10 4.5h4A1.5 1.5 0 0 1 15.5 6v1.5M3.5 12.5c5.5 2 11.5 2 17 0M12 13v2',
      ],
      [
        'laptop',
        'Computer',
        'laptop, electronics, tech, technology, gadgets, equipment',
        box(5, 5, 14, 10.5, 1.8),
        'M2.5 19h19',
      ],
      [
        'code',
        'Software',
        'code, apps, app, website, domain, hosting',
        '',
        'M8 7.5L3.5 12 8 16.5M16 7.5l4.5 4.5-4.5 4.5M13.7 5l-3.4 14',
      ],
      [
        'cloud',
        'Cloud storage',
        'cloud, icloud, backup',
        'M7 18.5a4.2 4.2 0 0 1-.5-8.3 5.5 5.5 0 0 1 10.7-1 4.7 4.7 0 0 1-.2 9.3z',
      ],
      [
        'printer',
        'Printing',
        'printer, print',
        'M5.5 9h13a2 2 0 0 1 2 2v5.5h-17V11a2 2 0 0 1 2-2z',
        'M7.5 9V4h9v5M7.5 14h9v6.5h-9z',
      ],
      [
        'folder',
        'Folder',
        'documents, paperwork, project, projects',
        'M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
      ],
      ['mail', 'Mail', 'post, postage, letter, email', box(3.5, 5.5, 17, 13, 2.5), 'M4.5 7.5L12 13l7.5-5.5'],
      [
        'megaphone',
        'Marketing',
        'megaphone, ads, advertising, promotion',
        'M4 10v4h3l9 4.5v-13L7 10z',
        'M19 10a3 3 0 0 1 0 4M8 14.5l1.3 4.5',
      ],
      [
        'flask',
        'Science',
        'flask, lab',
        'M10 4v5.5L5 18a1.7 1.7 0 0 0 1.5 2.5h11A1.7 1.7 0 0 0 19 18l-5-8.5V4z',
        'M8.5 4h7M7.3 15h9.4',
      ],
      [
        'scales',
        'Legal',
        'scales, lawyer, law, court',
        'M2.5 13L5 7.5 7.5 13a2.6 2.6 0 0 1-5 0zM16.5 13L19 7.5l2.5 5.5a2.6 2.6 0 0 1-5 0z',
        'M12 4v16M8 20h8M5 7.5c3 0 5-.5 7-2 2 1.5 4 2 7 2',
      ],
    ],
  ],
  [
    'Money',
    [
      [
        'cash',
        'Pay',
        'paycheque, paycheck, salary, wage, wages, income, cash, bursary, payday',
        box(3, 6.5, 18, 11, 2),
        `${o(12, 12, 2.5)}${dots([6.5, 12], [17.5, 12])}`,
      ],
      [
        'dollar',
        'Money',
        'dollar, tips, bonus, side hustle',
        o(12, 12, 8.5),
        'M14.9 9.3c-.5-1-1.5-1.5-2.9-1.5-1.7 0-2.9.8-2.9 2.1 0 3 6 1.3 6 4.3 0 1.3-1.3 2.1-3.1 2.1-1.4 0-2.6-.6-3.1-1.6M12 6v12',
      ],
      [
        'card',
        'Credit card',
        'card, credit, debt, debts, loan, loans, visa, mastercard, amex, debit, card payment, debt management',
        box(3, 5.5, 18, 13, 2.5),
        'M3 10h18M6.5 14.5h4',
      ],
      [
        'bank',
        'Bank',
        'bank fees, bank fee, interest, banking',
        'M12 4L3.5 9h17z',
        'M5.5 9v8M10 9v8M14 9v8M18.5 9v8M4.5 17h15M3.5 20h17',
      ],
      [
        'piggy',
        'Savings',
        'saving, save, piggy, piggy bank, rainy day',
        'M4.5 12.5c0-3.3 3.2-5.7 7-5.7 1 0 2 .1 2.8.4.8-.8 1.9-1.3 3.2-1.4l-.3 3.1c.7.6 1.2 1.3 1.5 2.1h1.8v4h-2.2c-.5.8-1.2 1.5-2 2v2.5h-3v-1.2a11 11 0 0 1-3.6 0v1.2h-3v-2.8c-1.4-1.1-2.2-2.5-2.2-4.2z',
        `M9.8 9.7c1.1-.3 2.2-.3 3.2 0M4.5 12.5c-1.1 0-1.7-.8-1.6-1.9${dots([15.3, 11.4])}`,
      ],
      [
        'wallet',
        'Wallet',
        'spending money, pocket money',
        'M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3h1.5A1.5 1.5 0 0 1 20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-12A2.5 2.5 0 0 1 4 17.5z',
        `M4 7.2c.4.5 1 .8 2 .8h11${dots([16, 14])}`,
      ],
      [
        'coins',
        'Coins',
        'change, coin, refund, refunds, cashback',
        `M4 7c0-1.5 2.2-2.5 5-2.5s5 1 5 2.5-2.2 2.5-5 2.5S4 8.5 4 7z${o(15.7, 15.5, 4.5)}`,
        'M4 7v8.5c0 1.3 2 2.3 4.5 2.5M4 11.3c0 1.3 2 2.3 4.5 2.5M14 7v1.5M15.7 13.7v3.6',
      ],
      [
        'growth',
        'Investments',
        'investment, investing, invest, stocks, growth, rrsp, tfsa, retirement, crypto',
        '',
        'M4 4v14.5A1.5 1.5 0 0 0 5.5 20H20M7.5 15l4-4.5 3 2.5L20 7M16 7h4v4',
      ],
      [
        'pie',
        'Budget',
        'pie, chart, plan, planning, report',
        'M11 4.7a8 8 0 1 0 8.3 8.3H11z',
        'M14.5 3.8a8 8 0 0 1 5.7 5.7h-5.7z',
      ],
      [
        'percent',
        'Discount',
        'percent, coupons, coupon, deals',
        o(12, 12, 8.5),
        `M8.5 15.5l7-7${dots([9, 9], [15, 15])}`,
      ],
      [
        'calculator',
        'Taxes',
        'tax, calculator, accounting, accountant',
        box(5, 3.5, 14, 17, 2.5),
        `M8.5 7.7h7${dots([8.5, 12], [12, 12], [15.5, 12], [8.5, 16], [12, 16], [15.5, 16])}`,
      ],
      [
        'swap',
        'Transfer',
        'swap, transfers, exchange, e-transfer',
        '',
        'M4.5 8.5h14.5M15.5 5L19 8.5 15.5 12M19.5 15.5H5M8.5 12L5 15.5 8.5 19',
      ],
      ['target', 'Goal', 'target, goals', o(12, 12, 8.5), `${o(12, 12, 4.5)}${dots([12, 12])}`],
      [
        'umbrella',
        'Emergency fund',
        'umbrella, rain, buffer, cushion',
        'M3.8 12a8.2 8.2 0 0 1 16.4 0z',
        'M12 3.8v-1M12 12v6a2 2 0 0 0 4 0',
      ],
    ],
  ],
  [
    'Nature and symbols',
    [
      [
        'sun',
        'Sun',
        'weather, sunny',
        o(12, 12, 4),
        'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4',
      ],
      [
        'leaf',
        'Leaf',
        'nature, eco, green',
        'M7 17.5C4 10.5 9 4.5 19.5 4.5c.5 10-5.5 16-12.5 13z',
        'M4 20.5c2-5 5.5-8 9.5-10',
      ],
      ['tree', 'Tree', 'forest, parks', 'M12 3.5l5 6h-2.3l4.3 6H5l4.3-6H7z', 'M12 15.5v5'],
      [
        'snowflake',
        'Winter',
        'snowflake, snow, cold',
        '',
        'M12 3.5v17M4.6 7.8l14.8 8.4M19.4 7.8L4.6 16.2M10 5l2 1.8L14 5M10 19l2-1.8 2 1.8',
      ],
      [
        'star',
        'Star',
        'favourite, favorite, special, wish, wishlist, wants',
        'M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z',
      ],
      [
        'sparkle',
        'Sparkle',
        'extra, extras, magic',
        'M11 5c.8 4.3 2.7 6.2 7 7-4.3.8-6.2 2.7-7 7-.8-4.3-2.7-6.2-7-7 4.3-.8 6.2-2.7 7-7z',
        'M18.5 3.5v4M16.5 5.5h4M18.5 17v3M17 18.5h3',
      ],
      ['flag', 'Flag', 'milestone, country', 'M6 4.5h12.5l-2.5 4 2.5 4H6z', 'M6 4v16.5'],
      ['bell', 'Reminder', 'bell, alert, alerts', 'M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5L19 18H5z', 'M10.5 20.7h3'],
      ['bookmark', 'Bookmark', 'saved, later', 'M7 4h10v16.5l-5-4-5 4z'],
      ['clock', 'Clock', 'time, late fees, overdue', o(12, 12, 8.5), 'M12 7.5V12l3 2'],
      [
        'question',
        'Question',
        'unknown, unsure',
        o(12, 12, 8.5),
        'M9.7 9.7a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2.9-1.2 1.6M12 16.5h.01',
      ],
      [
        'more',
        'Other',
        'misc, miscellaneous, everything else, general, various',
        o(12, 12, 8.5),
        dots([8, 12], [12, 12], [16, 12]),
      ],
    ],
  ],
];

/** @type {Map<string, { id: string, name: string, words: string[], body: string, detail: string }>} */
const BY_ID = new Map();
/** Each word or phrase, and the icon it belongs to. */
const BY_WORD = new Map();
for (const [, icons] of LIBRARY)
  for (const [id, name, list, body, detail = ''] of icons) {
    const words = [...new Set([name.toLowerCase(), ...list.split(', ')])];
    BY_ID.set(id, { id, name, words, body, detail });
    for (const word of words) if (!BY_WORD.has(word)) BY_WORD.set(word, id);
  }

export const isIcon = (id) => BY_ID.has(id);
export const iconName = (id) => BY_ID.get(id)?.name || '';

/** The icon as inline SVG, or nothing if there is no such icon. */
export function iconSVG(id) {
  const icon = BY_ID.get(id);
  if (!icon) return '';
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${icon.body ? `<path class="ico-b" d="${icon.body}"/>` : ''}${icon.detail ? `<path d="${icon.detail}"/>` : ''}</svg>`;
}

/** Words that say little by themselves: "Car payment" is about the car, "Other income" about income. */
const WEAK = new Set(['pay', 'money', 'other', 'bill', 'bills', 'fee', 'fees', 'personal', 'project', 'plan', 'save', 'extra', 'general', 'special', 'monthly', 'annual', 'yearly', 'supplies', 'card', 'home', 'shared']); // prettier-ignore
const wordsOf = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
const lookUp = (word) => BY_WORD.get(word) || BY_WORD.get(word.replace(/s$/, '')) || '';

/**
 * The icon that fits a category's name, or '' if none does. Phrases win over single words ("pet food"),
 * and later words over earlier ones ("home insurance" is insurance), except ones that say little.
 */
export function iconFor(name) {
  const whole = String(name || '')
    .trim()
    .toLowerCase();
  if (BY_WORD.has(whole)) return BY_WORD.get(whole);
  const words = wordsOf(name);
  for (let size = Math.min(3, words.length); size > 1; size--)
    for (let i = 0; i + size <= words.length; i++) {
      const id = lookUp(words.slice(i, i + size).join(' '));
      if (id) return id;
    }
  const byStrength = [...words.filter((w) => WEAK.has(w)), ...words.filter((w) => !WEAK.has(w))].reverse();
  for (const word of byStrength) if (lookUp(word)) return lookUp(word);
  return '';
}

/** Icons for what someone typed in the search box, best first: names and words that start with it. */
export function searchIcons(text) {
  const q = text.trim().toLowerCase();
  const score = (icon) => {
    if (icon.words.some((w) => w === q)) return 3;
    if (icon.words.some((w) => w.startsWith(q))) return 2;
    return icon.words.some((w) => w.split(/[\s-]/).some((part) => part.startsWith(q))) ? 1 : 0;
  };
  return [...BY_ID.values()]
    .map((icon) => ({ id: icon.id, s: score(icon) }))
    .filter((x) => x.s)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.id);
}
