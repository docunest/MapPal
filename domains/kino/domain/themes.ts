/** The kid theme playlist (owner-approved 2026-12-28): story worlds for a 4-7 year old meeting them for the first time.
 * Each title: [Kino id, level, English name]. Levels: G gentle start, M typical, C classic or stronger (watch together).
 * Chosen by an assistant (AI); edit freely. Mirrors the "Kid theme playlist" page. */
export type Level = "G" | "M" | "C";
export interface Theme {
  name: string;
  why: string;
  missing?: string;
  titles: [string, Level, string][];
}
export interface ThemeGroup {
  id: string;
  name: string;
  color: string;
  intro: string;
  themes: Theme[];
}
export const LEVELS: Record<Level, string> = {
  G: "Gentle start",
  M: "Typical",
  C: "Classic or stronger, watch together",
};
export const THEMES: ThemeGroup[] = [
  {
    id: "adventure",
    name: "Adventure figures",
    color: "#ff6b5b",
    intro:
      "The heroes kids play in the playground: pirates, knights, swordsmen, outlaws, explorers, cowboys, ninjas and vikings.",
    themes: [
      {
        name: "Pirates",
        why: "Ships, treasure maps, parrots and a captain everyone loves to beat.",
        titles: [
          ["s35211", "G", "TaleSpin"],
          ["m42257", "M", "Peter Pan"],
          ["m11684", "M", "Muppet Treasure Island"],
          ["m20980", "M", "The Pirates! Band of Misfits"],
          ["m11681", "C", "Treasure Island"],
        ],
      },
      {
        name: "Knights & castles",
        why: "Armour, dragons to befriend, and a kind young king.",
        titles: [
          ["m38231", "G", "Zog"],
          ["m26777", "G", "Little Knight Trenk"],
          ["m11268", "M", "The Sword in the Stone"],
          ["m52602", "M", "The Court Jester"],
          ["m52395", "C", "Ivanhoe"],
        ],
      },
      {
        name: "Musketeers & Zorro",
        why: "All for one: friendship, fencing and a masked hero.",
        titles: [
          ["m3249", "G", "The Three Musketeers (Mickey)"],
          ["m46758", "G", "Dogtanian and the Three Muskehounds"],
          ["m11521", "M", "The Three Musketeers"],
          ["m53410", "C", "The Three Musketeers"],
          ["m26085", "C", "Zorro"],
        ],
      },
      {
        name: "Robin Hood & outlaws",
        why: "Taking from the greedy, being fair, and the funny bandit.",
        titles: [
          ["m11203", "G", "Robin Hood (fox)"],
          ["m49174", "G", "The Highway Rat"],
          ["m61453", "M", "The Robber Hotzenplotz"],
          ["m12763", "C", "The Adventures of Robin Hood"],
        ],
      },
      {
        name: "Explorers & treasure hunters",
        why: "Maps, lost cities and curious reporters.",
        titles: [
          ["s29434", "G", "DuckTales"],
          ["s35390", "M", "The Adventures of Tintin (series)"],
          ["m33118", "M", "Missing Link"],
          ["m26503", "M", "Castle in the Sky"],
          ["m20294", "C", "Tintin: The Secret of the Unicorn"],
        ],
      },
      {
        name: "Cowboys & Native Americans",
        why: "Horses, the prairie, and the people who lived there first.",
        titles: [
          ["m41614", "G", "Yakari"],
          ["m21878", "G", "Lucky Luke: Go West"],
          ["m724", "M", "Spirit: Stallion of the Cimarron"],
          ["m36580", "M", "Fievel Goes West"],
          ["m35584", "C", "The Treasure of Silver Lake (Winnetou)"],
        ],
      },
      {
        name: "Ninjas & kung fu",
        why: "Training, discipline and a lot of silly fighting.",
        titles: [
          ["s29579", "G", "Ninjago"],
          ["m153", "M", "Kung Fu Panda"],
          ["s32589", "M", "Teenage Mutant Ninja Turtles"],
          ["m52340", "M", "TMNT: Mutant Mayhem"],
          ["s27241", "C", "Samurai Jack"],
        ],
      },
      {
        name: "Vikings & Norse",
        why: "Longships, Thor, trolls and the dragon riders.",
        titles: [
          ["m42619", "G", "Vic the Viking"],
          ["m8862", "M", "How to Train Your Dragon"],
          ["s31935", "M", "Hilda"],
          ["m40720", "C", "Valhalla"],
          ["m10740", "C", "The Secret of Kells"],
        ],
      },
    ],
  },
  {
    id: "magic",
    name: "Magic & fairy tale",
    color: "#9b7be0",
    intro:
      "Witches, wizards, fairies, dragons, giants and genies. Kind ones come first.",
    themes: [
      {
        name: "Witches",
        why: "From a kind witch on a broom to the green one in Oz.",
        titles: [
          ["m42686", "G", "Room on the Broom"],
          ["m32089", "G", "Kiki's Delivery Service"],
          ["m31163", "M", "Mary and the Witch's Flower"],
          ["m35828", "M", "Bedknobs and Broomsticks"],
          ["m41028", "C", "The Wizard of Oz"],
        ],
      },
      {
        name: "Wizards & magic nannies",
        why: "Spells, wands and grown-ups with magic.",
        titles: [
          ["m30669", "G", "Mary Poppins"],
          ["m24450", "M", "Nanny McPhee"],
          ["m10063", "C", "Howl's Moving Castle"],
          ["m140", "C", "Harry Potter and the Philosopher's Stone"],
        ],
      },
      {
        name: "Fairies & little folk",
        why: "Tiny people, forest spirits and blue Smurfs.",
        titles: [
          ["s19724", "G", "The Smurfs"],
          ["m52724", "G", "The Smurfs and the Magic Flute"],
          ["m7808", "G", "Tinker Bell and the Lost Treasure"],
          ["m21646", "M", "Arrietty"],
          ["m3246", "M", "FernGully"],
        ],
      },
      {
        name: "Dragons",
        why: "Clumsy young dragons first, big fire-breathers later.",
        titles: [
          ["m49750", "G", "Zog and the Flying Doctors"],
          ["m35812", "G", "Pete's Dragon"],
          ["m48571", "M", "My Father's Dragon"],
          ["m33476", "M", "Jim Button and Luke the Engine Driver"],
          ["m2363", "C", "Dragon Hunters"],
        ],
      },
      {
        name: "Giants, trolls & ogres",
        why: "Big and scary-looking, kind underneath.",
        titles: [
          ["m41797", "G", "The Gruffalo"],
          ["m26736", "G", "Trolls"],
          ["s31935", "M", "Hilda"],
          ["m342", "M", "Shrek"],
        ],
      },
      {
        name: "Sea folk & selkies",
        why: "Magic from the sea.",
        titles: [
          ["m25771", "G", "Ponyo"],
          ["m24602", "M", "Song of the Sea"],
          ["m46717", "C", "The Sea Beast"],
        ],
      },
      {
        name: "Unicorns & magic creatures",
        why: "Forest spirits, a luck dragon and the last unicorn.",
        titles: [
          ["m10208", "G", "My Neighbour Totoro"],
          ["m24131", "M", "The Cat Returns"],
          ["m57195", "C", "The Last Unicorn"],
          ["m26964", "C", "The NeverEnding Story"],
        ],
      },
      {
        name: "Genies & Arabian Nights",
        why: "Lamps, wishes, flying carpets and Sinbad.",
        titles: [
          ["m17145", "G", "Old Khottabych"],
          ["m5242", "M", "Aladdin's Magic Lamp"],
          ["m338", "M", "Aladdin"],
          ["m51600", "C", "The Golden Voyage of Sinbad"],
        ],
      },
      {
        name: "Classic fairy tales",
        why: "The old tales every child knows, told without romance.",
        titles: [
          ["m1087", "G", "Puss in Boots"],
          ["m13190", "G", "Cipollino"],
          ["m20292", "G", "Buratino"],
          ["m3088", "M", "Morozko"],
          ["m10639", "M", "The Snow Queen"],
        ],
      },
    ],
  },
  {
    id: "spooky",
    name: "Spooky, friendly first",
    color: "#3fae8f",
    intro:
      "Monsters, ghosts and skeletons met first as funny or kind, so the scary versions later are no shock.",
    themes: [
      {
        name: "Friendly monsters",
        why: "The monster under the bed is scared too.",
        missing: "Not in Kino yet: Where the Wild Things Are.",
        titles: [
          ["m41841", "G", "The Gruffalo's Child"],
          ["m369", "G", "Monsters, Inc."],
          ["m21684", "M", "Hotel Transylvania"],
        ],
      },
      {
        name: "Ghosts & mysteries",
        why: "Haunted houses where the ghost is always someone in a mask.",
        missing: "Not in Kino yet: Casper.",
        titles: [
          ["s33706", "M", "Scooby-Doo, Where Are You!"],
          ["m12408", "M", "The Muppet Christmas Carol"],
          ["s27475", "C", "Gravity Falls"],
        ],
      },
      {
        name: "Skeletons & the dead",
        why: "Day of the Dead, dancing bones and the famous skeleton fight.",
        titles: [
          ["m29051", "M", "Coco"],
          ["m36579", "M", "James and the Giant Peach"],
          ["m38725", "C", "Jason and the Argonauts"],
        ],
      },
    ],
  },
  {
    id: "scifi",
    name: "Modern & sci-fi",
    color: "#3d8fd6",
    intro: "Robots, aliens, rockets, inventors and superheroes.",
    themes: [
      {
        name: "Robots",
        why: "Robots with feelings, and a giant one who chooses to be good.",
        missing: "Not in Kino yet: WALL-E, Big Hero 6.",
        titles: [
          ["m725", "G", "Robots"],
          ["m15465", "G", "Adventures of Electronic"],
          ["m11515", "M", "The Iron Giant"],
          ["m60673", "M", "The Wild Robot"],
        ],
      },
      {
        name: "Aliens",
        why: "Visitors from space who need a friend.",
        titles: [
          ["m55918", "G", "The Smeds and the Smoos"],
          ["m35383", "G", "Shaun the Sheep: Farmageddon"],
          ["m533", "M", "Lilo & Stitch"],
          ["m4714", "M", "Planet 51"],
          ["m4168", "C", "E.T."],
        ],
      },
      {
        name: "Space travel",
        why: "Rockets, the Moon and a boy who flies a ship.",
        titles: [
          ["m64172", "G", "A Grand Day Out"],
          ["m52125", "G", "Moon Man"],
          ["m44305", "G", "Luis & Luca: Mission to the Moon"],
          ["m28021", "M", "Flight of the Navigator"],
        ],
      },
      {
        name: "Superheroes & secret agents",
        why: "Capes, gadgets and saving the day at night.",
        missing: "Not in Kino yet: The Incredibles, Megamind.",
        titles: [
          ["s29410", "G", "PJ Masks"],
          ["s18944", "G", "Phineas and Ferb"],
          ["s9917", "M", "The Penguins of Madagascar"],
        ],
      },
      {
        name: "Inventors & time machines",
        why: "Crazy machines, labs and a family from the future.",
        titles: [
          ["m25465", "G", "The Wrong Trousers"],
          ["m48166", "G", "A Close Shave"],
          ["m44678", "G", "Flåklypa Grand Prix"],
          ["s10535", "M", "Dexter's Laboratory"],
          ["m737", "M", "Meet the Robinsons"],
        ],
      },
      {
        name: "Dinosaurs",
        why: "The giants from long ago.",
        missing:
          "Only one in Kino. Not there yet: The Land Before Time, Dinosaur Train, Ice Age 3.",
        titles: [["m26174", "M", "The Good Dinosaur"]],
      },
    ],
  },
  {
    id: "cast",
    name: "Famous characters",
    color: "#e89a1c",
    intro:
      "The shared cast other kids and grown-ups talk about. Classics first, then today's.",
    themes: [
      {
        name: "Cartoon stars",
        why: "The slapstick heroes of old TV.",
        titles: [
          ["m35552", "G", "Popeye"],
          ["s13046", "G", "Tom and Jerry"],
          ["m14394", "G", "Snoopy Come Home"],
          ["m25987", "G", "The Peanuts Movie"],
        ],
      },
      {
        name: "Storybook friends",
        why: "Characters from the books kids grow up with.",
        titles: [
          ["m4670", "G", "Winnie the Pooh"],
          ["m24238", "G", "Paddington"],
          ["m48772", "G", "Moomins: Comet in Moominland"],
          ["m56270", "G", "Pippi Longstocking"],
          ["m34217", "G", "Karlsson on the Roof"],
        ],
      },
      {
        name: "European comic heroes",
        why: "Gauls, a schoolboy and a cowboy faster than his shadow.",
        titles: [
          ["m2383", "G", "The Twelve Tasks of Asterix"],
          ["m54799", "G", "Asterix and Cleopatra"],
          ["m58100", "G", "Little Nicholas"],
          ["m21878", "G", "Lucky Luke: Go West"],
        ],
      },
      {
        name: "Today's shared cast",
        why: "What his friends are likely to know now.",
        titles: [
          ["m2653", "G", "Toy Story"],
          ["m345", "G", "Cars"],
          ["m25464", "G", "Shaun the Sheep Movie"],
          ["m515", "M", "Madagascar"],
          ["m51932", "G", "Kakė Makė: My Film"],
        ],
      },
    ],
  },
  {
    id: "myths",
    name: "Myths & folklore",
    color: "#c2564a",
    intro:
      "Old stories from many countries, as stories: gods and heroes are characters, never faith.",
    themes: [
      {
        name: "Lithuanian & Baltic",
        why: "Home tales and our neighbours'.",
        missing:
          "Not in Kino yet: Eglė the Queen of Serpents. Read it aloud first; it ends sadly.",
        titles: [
          ["m48514", "C", "Aukso žirgas"],
          ["m65525", "C", "Nukitsamees (Estonia)"],
          ["m60786", "M", "Flow (Latvia)"],
        ],
      },
      {
        name: "Spain & Portugal",
        why: "Where you travel: Spanish studios and Spanish heroes.",
        missing:
          "Not in Kino yet: David the Gnome, Around the World with Willy Fog, Don Quixote. Read aloud: the Rooster of Barcelos.",
        titles: [
          ["m46758", "G", "Dogtanian and the Three Muskehounds"],
          ["m4714", "M", "Planet 51"],
          ["m26085", "C", "Zorro"],
        ],
      },
      {
        name: "Greek myths",
        why: "Zeus, heroes and monsters of Greece.",
        titles: [
          ["m2319", "M", "Hercules"],
          ["s35044", "M", "Hercules (series)"],
          ["m38725", "C", "Jason and the Argonauts"],
        ],
      },
      {
        name: "Russian & Slavic tales",
        why: "Baba Yaga, Father Frost and the wooden boy.",
        titles: [
          ["m12833", "G", "Three from Prostokvashino"],
          ["m20292", "G", "Buratino"],
          ["m17145", "G", "Old Khottabych"],
          ["m26980", "M", "Kingdom of Crooked Mirrors"],
          ["m3088", "M", "Morozko"],
        ],
      },
      {
        name: "Japanese",
        why: "Spirits, cat kingdoms and the bath-house.",
        titles: [
          ["m10208", "G", "My Neighbour Totoro"],
          ["m24131", "M", "The Cat Returns"],
          ["m10172", "C", "Spirited Away"],
        ],
      },
      {
        name: "Chinese",
        why: "Kung fu masters and the girl who became a warrior.",
        missing: "Only two in Kino.",
        titles: [
          ["m153", "M", "Kung Fu Panda"],
          ["m516", "C", "Mulan"],
        ],
      },
      {
        name: "African",
        why: "The savanna, the giraffe that went to Paris and the circle of life.",
        missing: "Not in Kino yet: Kirikou and the Sorceress.",
        titles: [
          ["m949", "M", "The Lion King"],
          ["m20251", "M", "Duma"],
          ["m25972", "M", "Born Free"],
          ["m21480", "C", "Zarafa"],
        ],
      },
      {
        name: "Native American",
        why: "Animal brothers, wild horses and old ways.",
        titles: [
          ["m41614", "G", "Yakari"],
          ["m724", "M", "Spirit: Stallion of the Cimarron"],
          ["m300", "M", "Brother Bear"],
          ["m20191", "C", "The Education of Little Tree"],
        ],
      },
    ],
  },
  {
    id: "nature",
    name: "Nature & animals",
    color: "#4c9a4a",
    intro:
      "Farm, forest, sea, jungle and ice, mostly through animals he can love.",
    themes: [
      {
        name: "Farm",
        why: "Sheep, pigs, spiders and summer in the country.",
        titles: [
          ["m25464", "G", "Shaun the Sheep Movie"],
          ["m11838", "G", "Babe"],
          ["m33140", "G", "The Children of Bullerby"],
          ["m2150", "M", "Charlotte's Web"],
        ],
      },
      {
        name: "Forest",
        why: "Foxes, wolves and bears.",
        titles: [
          ["m20651", "M", "Fantastic Mr. Fox"],
          ["m21389", "M", "The Fox and the Child"],
          ["m39289", "C", "Wolfwalkers"],
          ["m25257", "C", "The Bear"],
        ],
      },
      {
        name: "Ocean",
        why: "Whales, waves and islands.",
        missing: "Not in Kino yet: Finding Nemo, Octonauts.",
        titles: [
          ["m38228", "G", "The Snail and the Whale"],
          ["m25771", "G", "Ponyo"],
          ["m23423", "M", "Free Willy"],
          ["m61222", "M", "Kensuke's Kingdom"],
        ],
      },
      {
        name: "Jungle & savanna",
        why: "Lions, tigers, cheetahs and zoo animals who escape.",
        titles: [
          ["m29176", "G", "The Jungle Book"],
          ["m515", "M", "Madagascar"],
          ["m25972", "M", "Born Free"],
          ["m20251", "M", "Duma"],
        ],
      },
      {
        name: "Polar & snow",
        why: "Sled dogs, penguins and the North Pole.",
        titles: [
          ["m61500", "M", "Titina"],
          ["m60372", "M", "My Penguin Friend"],
          ["m5817", "M", "Balto"],
          ["m35064", "C", "Togo"],
        ],
      },
      {
        name: "Birds & flight",
        why: "Geese, eagles and a robot mother.",
        titles: [
          ["m52763", "M", "Fly Away Home"],
          ["m58206", "M", "Brothers of the Wind"],
          ["m60673", "M", "The Wild Robot"],
        ],
      },
      {
        name: "Dogs & pets",
        why: "Loyal friends who find their way home.",
        titles: [
          ["m28334", "G", "101 Dalmatians"],
          ["m42618", "G", "Lassie Come Home"],
          ["m26293", "M", "Homeward Bound"],
          ["m59354", "M", "The Incredible Journey"],
          ["m25007", "M", "Belle and Sebastian"],
        ],
      },
      {
        name: "Horses",
        why: "Wild stallions and the bond with a rider.",
        titles: [
          ["m724", "M", "Spirit: Stallion of the Cimarron"],
          ["m45213", "M", "The Black Stallion"],
          ["m21112", "C", "Black Beauty"],
          ["m57339", "C", "The Man from Snowy River"],
        ],
      },
      {
        name: "Insects",
        why: "The small world under our feet.",
        missing:
          "None in Kino yet. Worth adding: A Bug's Life, Maya the Bee, Minuscule (no words).",
        titles: [],
      },
    ],
  },
  {
    id: "feelings",
    name: "Life & feelings",
    color: "#d65a8a",
    intro:
      "Hard things met first in a safe story: feelings, friendship, being different and saying goodbye.",
    themes: [
      {
        name: "Feelings",
        why: "Joy, sadness, anger and fear, and that all of them are OK.",
        titles: [
          ["m4670", "G", "Winnie the Pooh"],
          ["m41841", "G", "The Gruffalo's Child"],
          ["m31015", "M", "The Grinch"],
          ["m24826", "M", "Inside Out"],
        ],
      },
      {
        name: "Friendship",
        why: "Making friends, being jealous, and making up again.",
        titles: [
          ["m2653", "G", "Toy Story"],
          ["m22287", "G", "Ernest & Celestine"],
          ["m10208", "G", "My Neighbour Totoro"],
          ["m11515", "M", "The Iron Giant"],
        ],
      },
      {
        name: "Being different",
        why: "Looking or being different, and why that's fine.",
        titles: [
          ["m2814", "G", "The Ugly Duckling"],
          ["m296", "G", "Horton Hears a Who!"],
          ["m8862", "M", "How to Train Your Dragon"],
          ["m342", "M", "Shrek"],
          ["m60673", "M", "The Wild Robot"],
        ],
      },
      {
        name: "Death & loss",
        why: "A first, gentle meeting with goodbye, best watched together.",
        titles: [
          ["m33894", "G", "The Snowman and the Snowdog"],
          ["m4009", "M", "Up"],
          ["m29051", "M", "Coco"],
          ["m2150", "M", "Charlotte's Web"],
          ["m949", "M", "The Lion King"],
        ],
      },
      {
        name: "Courage & trying again",
        why: "Being scared and doing it anyway.",
        titles: [
          ["m49180", "G", "Stick Man"],
          ["m34452", "M", "The Rescuers"],
          ["m153", "M", "Kung Fu Panda"],
          ["m35585", "C", "The Brave Little Toaster"],
        ],
      },
      {
        name: "Honesty & kindness",
        why: "Telling the truth and being good to others.",
        titles: [
          ["m29099", "G", "Paddington 2"],
          ["m296", "G", "Horton Hears a Who!"],
          ["m31015", "M", "The Grinch"],
          ["m22891", "C", "Pinocchio"],
        ],
      },
    ],
  },
];
export const themeIds = () => [
  ...new Set(
    THEMES.flatMap((g) => g.themes.flatMap((t) => t.titles.map((x) => x[0]))),
  ),
];
