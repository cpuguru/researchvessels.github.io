"use strict";
// Stops in export order. Initial camera angles and descriptions are editorial.
const tourData = {
  "decks": [
    {
      "id": 18,
      "name": "Pilothouse",
      "file": "res-0-18.jpg",
      "width": 2475,
      "height": 1108
    },
    {
      "id": 26,
      "name": "01 Deck",
      "file": "res-0-26.jpg",
      "width": 3900,
      "height": 1691
    },
    {
      "id": 27,
      "name": "Main Deck",
      "file": "res-0-27.jpg",
      "width": 5400,
      "height": 1964
    },
    {
      "id": 64,
      "name": "Below Deck",
      "file": "res-0-64.jpg",
      "width": 5400,
      "height": 1815
    }
  ],
  "scenes": [
    {
      "id": 5,
      "name": "Captain's Chair View",
      "deck": 18,
      "pin": 1,
      "x": 1333,
      "y": 513,
      "yaw": 148,
      "pitch": 9,
      "description": "Banks of screens, radios and controls wrap around the chair beneath the bridge windows."
    },
    {
      "id": 9,
      "name": "Aft Steering Station",
      "deck": 18,
      "pin": 2,
      "x": 558,
      "y": 732,
      "yaw": 180,
      "pitch": 12,
      "description": "Two control sticks sit on a console facing the windows at the aft end of the bridge."
    },
    {
      "id": 12,
      "name": "View of Observation Platform",
      "deck": 18,
      "pin": 3,
      "x": 843,
      "y": 342,
      "yaw": 0,
      "pitch": 0,
      "description": "An exterior landing, steps and railings lead up above the pilothouse."
    },
    {
      "id": 20,
      "name": "PI Berthing Area",
      "deck": 26,
      "pin": 4,
      "x": 1639,
      "y": 679,
      "yaw": 0,
      "pitch": 10,
      "description": "Blue curtains divide upper and lower bunks in the chief scientist's quarters."
    },
    {
      "id": 23,
      "name": "Bow",
      "deck": 26,
      "pin": 5,
      "x": 3407,
      "y": 872,
      "yaw": 165,
      "pitch": 6,
      "description": "A yellow enclosure stands inside the bow rail, with water and shoreline beyond."
    },
    {
      "id": 28,
      "name": "Working Deck",
      "deck": 27,
      "pin": 8,
      "x": 1395,
      "y": 908,
      "yaw": 175,
      "pitch": 4,
      "description": "Looking forward across the open work space toward cable drums and the superstructure."
    },
    {
      "id": 31,
      "name": "Dry Lab",
      "deck": 27,
      "pin": 6,
      "x": 2730,
      "y": 580,
      "yaw": 180,
      "pitch": 8,
      "description": "A broad counter fills the foreground, with equipment and a wall display beyond it."
    },
    {
      "id": 34,
      "name": "Wet Lab",
      "deck": 27,
      "pin": 7,
      "x": 2804,
      "y": 1175,
      "yaw": 8,
      "pitch": 8,
      "description": "A circular instrument frame sits in an aisle under exposed pipes."
    },
    {
      "id": 37,
      "name": "Conference Room",
      "deck": 27,
      "pin": 11,
      "x": 3204,
      "y": 1250,
      "yaw": 145,
      "pitch": 6,
      "description": "A whiteboard hangs beside an open door in a small meeting space."
    },
    {
      "id": 40,
      "name": "Galley",
      "deck": 27,
      "pin": 9,
      "x": 3842,
      "y": 595,
      "yaw": 137,
      "pitch": 9,
      "description": "Wooden cabinets frame the galley worktop and microwave."
    },
    {
      "id": 43,
      "name": "Multibeam Tech Area",
      "deck": 27,
      "pin": 10,
      "x": 3175,
      "y": 670,
      "yaw": -33,
      "pitch": 6,
      "description": "A chair and a bank of screens sit beside a passage in the multibeam work area."
    },
    {
      "id": 46,
      "name": "Electric Drive Room",
      "deck": 64,
      "pin": 13,
      "x": 816,
      "y": 818,
      "yaw": 0,
      "pitch": 8,
      "description": "Cables and pipes surround a large cylindrical machine through a rounded opening."
    },
    {
      "id": 49,
      "name": "Winch Room",
      "deck": 64,
      "pin": 14,
      "x": 1142,
      "y": 759,
      "yaw": 25,
      "pitch": 10,
      "description": "Coiled cable covers a winch drum in the foreground."
    },
    {
      "id": 52,
      "name": "Motor Room Aft",
      "deck": 64,
      "pin": 15,
      "x": 1543,
      "y": 952,
      "yaw": 185,
      "pitch": 6,
      "description": "A narrow aisle runs between pipes and machinery, with a red wheel on one side."
    },
    {
      "id": 55,
      "name": "Motor Room Fore",
      "deck": 64,
      "pin": 16,
      "x": 2136,
      "y": 967,
      "yaw": 170,
      "pitch": 9,
      "description": "Upright pipes run past machinery in a brightly lit compartment."
    },
    {
      "id": 58,
      "name": "Berthing - Science/Crew",
      "deck": 64,
      "pin": 17,
      "x": 3071,
      "y": 1041,
      "yaw": 149,
      "pitch": 6,
      "description": "Curtains partially cover stacked bunks in the shared sleeping space."
    },
    {
      "id": 61,
      "name": "Light Machinery Room",
      "deck": 64,
      "pin": 12,
      "x": 2848,
      "y": 506,
      "yaw": 0,
      "pitch": 8,
      "description": "A vertical tank and pipes stand beside yellow equipment."
    }
  ]
};
