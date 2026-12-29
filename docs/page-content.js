'use strict';
/** Editable page copy and navigation order.
 * Keep IDs stable. Text is plain text, not HTML.
 */
const SITE = {
  name: 'Ronu.one',
  description: 'Triathlon, science, markets and making. Ideas to explore. Models to test. Things to build.',
  sectionOrder: ['triathlon', 'science', 'markets', 'maker'],
  footer: 'Since 2022',
  carousel: {intervalMs: 8000, autoplay: true, introParagraphs: 1},
  labels: {
    sections: 'Sections', articles: 'Articles', topics: 'Topics', projects: 'Projects', images: 'Maker images',
    pause: 'Pause', play: 'Play', previous: 'Previous', next: 'Next',
    chooseSection: 'Choose a section', chooseImage: 'Choose an image',
    imageError: 'This image could not load. Open the original.',
    searchPlaceholder: 'What are you curious about?'
  }
};

// kind selects the collection below the shared page header.
const MAIN_PAGES = {
  all: {
    name: 'Explore', kind: 'sections',
    start: 'Stay ', end: 'curious.', breakSentence: false,
    intro: 'Welcome to my lab.\nIdeas to explore. Models to test. Things to build.'
  },
  triathlon: {
    name: 'Triathlon', kind: 'articles', icon: 'endurance',
    start: 'Getting comfortable ', end: 'with discomfort.',
    intro: "I set a goal, make a plan and start training. A lot of it is repetition, with adjustments along the way.\n\nSometimes I go further than I expected. Other times, I can’t finish something I’ve done before. And I start wondering why. What changed? Was it the training, the recovery, something else?\n\nI enjoy the sport because it allows me to figure out what’s happening in my body and what I could do differently. There’s a lot I still don’t understand.",
    articleIds: ['sunlight-to-step']
  },
  science: {
    name: 'Science', kind: 'articles', icon: 'prediction',
    start: 'Finding patterns ', end: 'within the chaos.',
    intro: "Some everyday things make me curious. Why does traffic stop when nothing is blocking the road? Why is a roll of the dice so hard to predict?\n\nI like looking for the rules and patterns behind what I see.",
    articleIds: ['prediction']
  },
  markets: {
    name: 'Markets', kind: 'articles', icon: 'markets',
    start: 'Pricing the future ', end: 'before it happens.',
    intro: "Will rates fall? What will the dollar be worth tomorrow? What drives prices? And what happens if the forecast is wrong?\n\nI’m always trying to make the best decision the data can support. But in the end, the market doesn’t care.",
    articleIds: ['usd-cash-allocation'],
    model: {
      title: 'USD Cash Allocation Model',
      status: 'I’m working on the model interface and will release it soon.'
    }
  },
  maker: {
    name: 'Maker', kind: 'gallery', icon: 'maker',
    start: 'What happens when ', end: 'an idea becomes real?',
    intro: '',
    game: {
      heading: 'Games', title: 'Afterglow',
      intro: 'I built Afterglow for family game nights. We sit around the table and use our phones to hold our cards.',
      example: 'I pick a card and say “childhood.” You each play a card that fits the clue. Once we shuffle them and turn them over, can you tell which one is mine?',
      action: 'Play Afterglow', url: 'https://play.ronu.one/', players: '3–8 players or solo',
      cards: [
        {src: '/assets/afterglow/carta-049.webp', alt: 'Two teddy bears in a sunlit window.'},
        {src: '/assets/afterglow/carta-043.webp', alt: 'A child asleep beside an open book under a swirling moon.'},
        {src: '/assets/afterglow/carta-051.webp', alt: 'A wooden horse in front of a carousel at sunset.'}
      ]
    },
    articleIds: ['ronu-nest', 'garage-door', 'series-63-study-guide']
  }
};

// Explore-only summaries. Section pages keep their own wording above.
// Optional featured links share a reserved button area in every section.
const HOME_SECTIONS = {
  triathlon: {start: 'Getting comfortable ', end: 'with discomfort.', intro: '', featured: {articleId: 'sunlight-to-step', lines: ['From Sunlight', 'to the Finish Line']}},
  science: {icon: 'science', start: 'Asking why. ', end: 'Understanding how.', intro: '', featured: {articleId: 'prediction', lines: ['The Complexity', 'of Prediction']}},
  markets: {parts: ['Pricing the future ', 'before it happens.', ' Make the best decision ', 'the data can support.'], intro: ''},
  maker: {start: 'Turning ideas ', end: 'into things that work.', featured: {articleId: 'ronu-nest', action: 'Open'}}
};

// Short card summaries only. Full article metadata remains in content.js.
const ARTICLE_PREVIEWS = {
  'ronu-nest': {icon: 'camera', summary: 'I built a dashboard to view my three Ring cameras, record motion events and share access with my family.'},
  'garage-door': {icon: 'maker', summary: 'An insulated timber-and-plywood rebuild. Explore the 3D model, cuts and illustrated assembly.', image: '/assets/garage-door/garage-door-final-cad.png', alt: 'CAD view of two outward-opening garage doors with a clean white panel finish.', action: 'Explore the build'},
  'sunlight-to-step': {icon: 'endurance', summary: 'A race, a plate of pasta and the work inside a muscle.'},
  prediction: {icon: 'prediction', summary: 'Patterns and uncertainty, starting with a roll of the dice.'}
};
const MAKER_GALLERY = {
  film: {src: '/assets/night-scenes.mp4', poster: '/assets/football-night-hd.webp', label: 'Watch the sequence · 20 seconds'},
  images: [
    {id: 'football', title: 'Football at night', src: '/assets/football-night-hd.webp', width: 1940, height: 811, alt: 'Four young friends watching a floodlit football game through a fence at night.'},
    {id: 'manhattan', title: 'Manhattan reflections', src: '/assets/manhattan-reflections-hd.webp', width: 1941, height: 810, alt: 'A man sitting in a quiet garden, looking across the Hudson toward Manhattan at night.'},
    {id: 'runner', title: 'Night runner', src: '/assets/night-runner-hd.webp', width: 1932, height: 814, alt: 'A tall, lean runner on a lamplit waterfront path, with Manhattan across the river at night.'}
  ]
};


