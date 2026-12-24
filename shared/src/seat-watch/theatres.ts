import type { City } from "./types";

export interface TheatreEntry {
  id: string;
  name: string;
  city: City;
  locality: string;
  formatTags: string[];
  lat: number;
  lng: number;
}

export const THEATRE_DIRECTORY: TheatreEntry[] = [
  // Hyderabad — Banjara Hills / Jubilee Hills / Madhapur / Gachibowli / RTC X Roads / Central
  {
    id: "hyd-amb",
    name: "AMB Cinemas",
    city: "hyderabad",
    locality: "Gachibowli",
    formatTags: ["Dolby Atmos", "M-Screen", "Laser"],
    lat: 17.4573,
    lng: 78.3635,
  },
  {
    id: "hyd-pvr-nexus",
    name: "PVR: Nexus Mall (Forum)",
    city: "hyderabad",
    locality: "Kukatpally",
    formatTags: ["4DX", "Dolby Atmos"],
    lat: 17.4849,
    lng: 78.3887,
  },
  {
    id: "hyd-prasads",
    name: "Prasads Multiplex",
    city: "hyderabad",
    locality: "Necklace Road",
    formatTags: ["PCX", "Dolby Atmos"],
    lat: 17.4126,
    lng: 78.4659,
  },
  {
    id: "hyd-aaa",
    name: "AAA Cinemas",
    city: "hyderabad",
    locality: "Ameerpet",
    formatTags: ["LED", "Dolby Atmos"],
    lat: 17.4375,
    lng: 78.4483,
  },
  {
    id: "hyd-pvr-inorbit",
    name: "PVR: Inorbit Mall",
    city: "hyderabad",
    locality: "Madhapur",
    formatTags: ["IMAX", "Dolby Atmos"],
    lat: 17.4347,
    lng: 78.3865,
  },
  {
    id: "hyd-inox-gvk",
    name: "INOX: GVK One",
    city: "hyderabad",
    locality: "Banjara Hills",
    formatTags: ["Insignia", "Laser"],
    lat: 17.4193,
    lng: 78.4486,
  },
  {
    id: "hyd-pvr-preston",
    name: "PVR: Preston Prime",
    city: "hyderabad",
    locality: "Gachibowli",
    formatTags: ["LUXE", "Laser"],
    lat: 17.4418,
    lng: 78.3652,
  },
  {
    id: "hyd-pvr-panjagutta",
    name: "PVR: Next Galleria Mall",
    city: "hyderabad",
    locality: "Panjagutta",
    formatTags: ["4DX", "Laser"],
    lat: 17.4256,
    lng: 78.4508,
  },
  {
    id: "hyd-sudarshan",
    name: "Sudarshan 35MM",
    city: "hyderabad",
    locality: "RTC X Roads",
    formatTags: ["Dolby Atmos", "Single Screen"],
    lat: 17.4063,
    lng: 78.4962,
  },
  {
    id: "hyd-devi",
    name: "Devi 70MM",
    city: "hyderabad",
    locality: "RTC X Roads",
    formatTags: ["Dolby Atmos", "Single Screen"],
    lat: 17.4065,
    lng: 78.4965,
  },
  {
    id: "hyd-sandhya",
    name: "Sandhya 70MM",
    city: "hyderabad",
    locality: "RTC X Roads",
    formatTags: ["Single Screen"],
    lat: 17.4059,
    lng: 78.4972,
  },
  {
    id: "hyd-art-sarath",
    name: "Asian Mukta A2: Sarath City",
    city: "hyderabad",
    locality: "Kondapur",
    formatTags: ["Laser"],
    lat: 17.4581,
    lng: 78.3627,
  },
  {
    id: "hyd-inox-gsm",
    name: "INOX: GSM Mall",
    city: "hyderabad",
    locality: "Miyapur",
    formatTags: ["Laser"],
    lat: 17.4988,
    lng: 78.3347,
  },
  {
    id: "hyd-miraj-balanagar",
    name: "Miraj Cinemas: Cine Town",
    city: "hyderabad",
    locality: "Miyapur",
    formatTags: ["Dolby Atmos"],
    lat: 17.4945,
    lng: 78.3612,
  },
  {
    id: "hyd-asian-m-cube",
    name: "Asian M Cube Mall",
    city: "hyderabad",
    locality: "Attapur",
    formatTags: ["Dolby Atmos"],
    lat: 17.3679,
    lng: 78.4272,
  },
  {
    id: "hyd-cinepolis-mantra",
    name: "Cinepolis: Mantra Mall",
    city: "hyderabad",
    locality: "Attapur",
    formatTags: ["4DX", "Laser"],
    lat: 17.3621,
    lng: 78.4292,
  },
  {
    id: "hyd-pvr-irrum",
    name: "PVR: Irrum Manzil",
    city: "hyderabad",
    locality: "Panjagutta",
    formatTags: ["IMAX", "Laser"],
    lat: 17.4216,
    lng: 78.4573,
  },
  {
    id: "hyd-cinepolis-lulu",
    name: "Cinepolis: Lulu Mall",
    city: "hyderabad",
    locality: "Kukatpally",
    formatTags: ["Macro XE", "Dolby Atmos"],
    lat: 17.4847,
    lng: 78.3976,
  },
  {
    id: "hyd-aparana",
    name: "Aparna Cinemas",
    city: "hyderabad",
    locality: "Nallagandla",
    formatTags: ["Dolby Atmos", "Laser"],
    lat: 17.4701,
    lng: 78.3088,
  },
  {
    id: "hyd-inox-ashoka",
    name: "INOX: Ashoka One Mall",
    city: "hyderabad",
    locality: "Kukatpally",
    formatTags: ["Laser"],
    lat: 17.4878,
    lng: 78.4143,
  },

  // Bengaluru — Indiranagar / Koramangala / Whitefield / MG Road / Jayanagar / Malleshwaram
  {
    id: "blr-pvr-forum-kora",
    name: "PVR: Forum Mall (Nexus)",
    city: "bengaluru",
    locality: "Koramangala",
    formatTags: ["IMAX", "4DX", "Dolby Atmos"],
    lat: 12.9345,
    lng: 77.6113,
  },
  {
    id: "blr-pvr-director-kora",
    name: "PVR: Director's Cut, Nexus",
    city: "bengaluru",
    locality: "Koramangala",
    formatTags: ["LUXE", "Laser"],
    lat: 12.9346,
    lng: 77.6115,
  },
  {
    id: "blr-pvr-orion",
    name: "PVR: Orion Mall",
    city: "bengaluru",
    locality: "Malleshwaram",
    formatTags: ["IMAX", "4DX", "Gold"],
    lat: 13.0111,
    lng: 77.555,
  },
  {
    id: "blr-inox-garuda",
    name: "INOX: Garuda Mall",
    city: "bengaluru",
    locality: "MG Road",
    formatTags: ["Laser", "Dolby Atmos"],
    lat: 12.9702,
    lng: 77.6101,
  },
  {
    id: "blr-pvr-lido",
    name: "PVR: Lido Mall",
    city: "bengaluru",
    locality: "Indiranagar",
    formatTags: ["Laser"],
    lat: 12.9749,
    lng: 77.6203,
  },
  {
    id: "blr-cinepolis-royal",
    name: "Cinepolis: Royal Meenakshi Mall",
    city: "bengaluru",
    locality: "Bannerghatta Road",
    formatTags: ["IMAX", "4DX"],
    lat: 12.8756,
    lng: 77.5955,
  },
  {
    id: "blr-pvr-phoenix",
    name: "PVR: Phoenix Marketcity",
    city: "bengaluru",
    locality: "Whitefield",
    formatTags: ["IMAX", "4DX", "PXL"],
    lat: 12.9958,
    lng: 77.6964,
  },
  {
    id: "blr-inox-nexus-wf",
    name: "INOX: Nexus Whitefield",
    city: "bengaluru",
    locality: "Whitefield",
    formatTags: ["Insignia", "Laser"],
    lat: 12.9571,
    lng: 77.7498,
  },
  {
    id: "blr-pvr-vega",
    name: "PVR: Vega City",
    city: "bengaluru",
    locality: "Bannerghatta Road",
    formatTags: ["IMAX", "4DX"],
    lat: 12.9082,
    lng: 77.6012,
  },
  {
    id: "blr-cinepolis-lulu",
    name: "Cinepolis: Lulu Mall",
    city: "bengaluru",
    locality: "Rajajinagar",
    formatTags: ["Macro XE", "Dolby Atmos"],
    lat: 12.9781,
    lng: 77.5624,
  },
  {
    id: "blr-inox-mantri",
    name: "INOX: Mantri Square",
    city: "bengaluru",
    locality: "Malleshwaram",
    formatTags: ["Laser", "MX4D"],
    lat: 12.9916,
    lng: 77.5712,
  },
  {
    id: "blr-urvashi",
    name: "Urvashi Theatre",
    city: "bengaluru",
    locality: "Lalbagh Road",
    formatTags: ["4K Laser", "Dolby Atmos"],
    lat: 12.9539,
    lng: 77.5877,
  },
  {
    id: "blr-rex",
    name: "INOX: Galleria Mall",
    city: "bengaluru",
    locality: "Yelahanka",
    formatTags: ["IMAX", "Laser"],
    lat: 13.0998,
    lng: 77.5963,
  },
  {
    id: "blr-pvr-mall-asia",
    name: "PVR: Mall of Asia",
    city: "bengaluru",
    locality: "Hebbal",
    formatTags: ["LUXE", "PXL", "Dolby Atmos"],
    lat: 13.0706,
    lng: 77.5919,
  },
  {
    id: "blr-pvr-bhartiya",
    name: "PVR: Bhartiya Mall",
    city: "bengaluru",
    locality: "Hebbal",
    formatTags: ["Laser", "Dolby Atmos"],
    lat: 13.0819,
    lng: 77.6416,
  },
  {
    id: "blr-gopalan-banner",
    name: "Cinepolis: Orion Avenue",
    city: "bengaluru",
    locality: "Banaswadi",
    formatTags: ["Laser"],
    lat: 13.0056,
    lng: 77.6383,
  },
];

export function getLocalitiesForCity(city: City): string[] {
  const set = new Set<string>();
  for (const t of THEATRE_DIRECTORY) {
    if (t.city === city) set.add(t.locality);
  }
  return Array.from(set).sort();
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
