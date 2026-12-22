import arcjet, { shield, detectBot, slidingWindow } from '@arcjet/node';

const aj = arcjet({
  key: process.env.ARCJET_KEY,
  rules: [
    shield({ mode: 'LIVE' }),
    detectBot({
      mode: 'LIVE', 
      allow: [
        'CATEGORY:SEARCH_ENGINE', 
        'CATEGORY:PREVIEW',
      ],
    }),
    slidingWindow({
      mode: 'LIVE',
      windowSize: 60,
      max: 10, 
      interval: 10, 
      capacity: 10, 
    }),
  ],
});

export default aj;