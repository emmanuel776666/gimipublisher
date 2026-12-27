
require("dotenv").config();

const cron = require("node-cron");
const http = require("http");

const PORT = process.env.PORT || 3000;

http.createServer((req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/plain"
  });

  res.end("Morning News Bot is running.");

}).listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});


const Parser = require("rss-parser");
const { GoogleGenAI } = require("@google/genai");

const parser = new Parser();


const apiKeys = [
  process.env.GEMINI_API_KEY,
  process.env.GEMINI_API_KEY_2
].filter(Boolean);

if (apiKeys.length === 0) {
  throw new Error("No Gemini API keys are configured.");
}


// // ================================
// // GREETINGS
// // ================================

// const morningGreetings = [
//   "🌍 Here's what happened while you were away. These are the stories making headlines.",
//   "📰 The biggest stories you need to know today, all in one place.",
//   "🚨 Here are the latest developments you shouldn't miss today.",
//   "👀 A lot is happening around the world. Here are the stories worth your attention.",
//   "📢 Your daily news update is here. Here's what you need to know.",
//   "🔥 These are the stories everyone should be talking about today.",
//   "🌐 What's happening around the world? Here's your latest update."
// ];
// function getRandomGreeting() {

//   const randomIndex =
//     Math.floor(Math.random() * morningGreetings.length);

//   return morningGreetings[randomIndex];
// }

// ================================
// DATE FUNCTIONS
// ================================

function getNigeriaDate(daysOffset = 0) {

  const now = new Date();

  const nigeriaDate = new Date(
    now.toLocaleString("en-US", {
      timeZone: "Africa/Lagos"
    })
  );

  nigeriaDate.setDate(
    nigeriaDate.getDate() + daysOffset
  );

  return nigeriaDate.toISOString().split("T")[0];
}


function getNigeriaYesterday() {
  return getNigeriaDate(-1);
}


// ================================
// NEWS SOURCES
// ================================

const feeds = {

  nigeria: [
    "https://www.channelstv.com/feed/"
  ],

  world: [
    "https://feeds.bbci.co.uk/news/world/rss.xml"
  ],

  football: [
    "https://feeds.bbci.co.uk/sport/football/rss.xml"
  ],

  technology: [
    "https://feeds.bbci.co.uk/news/technology/rss.xml"
  ],

  economy: [
    "https://feeds.bbci.co.uk/news/business/rss.xml"
  ]

};

// ================================
// NEWS IMAGES
// ================================

const newsImages = [
  "https://i.ibb.co/cSvsw4x3/Football-News-Stadium-Stars-Collage.png",
  "https://i.ibb.co/VWLRFjpm/image-6e978efb.jpg",
  "https://i.ibb.co/8ghD286d/image-89f074ae.jpg",
  "https://i.ibb.co/GfqsDGJ1/Breaking-News-Globe-Broadcast.webp"
];

function getRandomImage() {
  const randomIndex = Math.floor(Math.random() * newsImages.length);
  return newsImages[randomIndex];
}


// ================================
// GET RSS FEED
// ================================

async function getFeed(url) {

  try {

    const feed = await parser.parseURL(url);

    return feed.items.map((item) => ({

      title: item.title,

      description:
        item.contentSnippet ||
        item.content ||
        item.summary ||
        "",

      date:
        item.isoDate ||
        item.pubDate ||
        "",

      link:
        item.link ||
        ""

    }));

  } catch (error) {

    console.log("Feed error:", url);

    return [];

  }

}


// ================================
// COLLECT NEWS
// ================================


async function collectNews(targetDate, beforeHour = null) {
  console.log("Researching news...");
  console.log("Target date:", targetDate);

  if (beforeHour !== null) {
    console.log(`Only including news published before ${beforeHour}:00 Nigeria time.`);
  }

  const results = {};

  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  });

  for (const category of Object.keys(feeds)) {
    results[category] = [];

    for (const feedUrl of feeds[category]) {
      const articles = await getFeed(feedUrl);

      for (const article of articles) {
        if (!article.date) continue;

        const publishedDate = new Date(article.date);

        if (Number.isNaN(publishedDate.getTime())) continue;

        const parts = formatter.formatToParts(publishedDate);
        const values = {};

        for (const part of parts) {
          values[part.type] = part.value;
        }

        const articleDate =
          `${values.year}-${values.month}-${values.day}`;

        const articleHour = Number(values.hour);

        if (articleDate !== targetDate) continue;

        // For the 5 PM post, exclude news published at or after 5 PM.
        if (beforeHour !== null && articleHour >= beforeHour) {
          continue;
        }

        results[category].push(article);
      }
    }
  }

  return results;
}



// ================================
// CREATE MORNING POST
// ================================


async function createMorningPost(news) {
  console.log("Creating morning post with Gemini...");

  const prompt = `

You are a professional morning news editor.

Today is ${getNigeriaDate()}.

The target news date is ${getNigeriaYesterday()}.

The news below was collected from RSS feeds.

Create a Facebook morning news briefing about important events that happened yesterday.

IMPORTANT:

- Start immediately with the first Football news story.
- Do NOT write an introduction.
- Do NOT write a greeting before the news.
- Do NOT add a general headline.
- Do NOT write "FOOTBALL" before the first Football story.
- The first line must contain actual Football news.
- Write each story as a clear, engaging news paragraph.
- Only use information contained in the supplied news.
- Do not invent facts or add stories that are not supplied.
- Select the most important stories.
- Never mention the source in either Football story.
- Across the entire briefing, mention a source in only TWO stories maximum.
- Choose the two most suitable stories from World, Nigeria, Technology and Economy.
- When mentioning a source, put it naturally at the END of the story.
- Use wording such as "BBC reported" or "Channels Television reported".
- Do not start any story with "According to BBC" or "BBC reports".
- Do not force source mentions into stories where they are unnecessary.
- Keep the language simple and natural.
- No Markdown.
- No URLs or website addresses.
- Maximum 450 words.
- Do not use numbered lists.
- Leave a blank line between stories.

NEWS ORDER:

1. Two important Football stories without a category heading.
2. Two World stories under 🌍 WORLD NEWS.
3. Two Nigeria stories under 🇳🇬 NIGERIA NEWS.
4. Two Technology stories under 💻 TECHNOLOGY.
5. Two Economy/Business stories under 💰 ECONOMY.

- If a category contains fewer than 2 suitable stories, do not invent stories. Briefly state that fewer verified updates were available for that category.
- End with one short positive morning message.
- After the closing message, add exactly five relevant hashtags.
- Include source hashtags such as #BBCNews and #ChannelsTelevision when those sources appear in the supplied stories.
- Use the remaining hashtags for relevant news topics.
- Put all five hashtags together on the final line.

Use exactly this structure:

[Start directly with the first Football news story]

[Second Football news story]

🌍 WORLD NEWS:

[Two World stories]

🇳🇬 NIGERIA NEWS:

[Two Nigeria stories]

💻 TECHNOLOGY:

[Two Technology stories]

💰 ECONOMY:

[Two Economy/Business stories]

[Short positive morning closing message]

[Five relevant hashtags]

NEWS DATA:

NIGERIA:
${JSON.stringify(news.nigeria, null, 2)}

WORLD:
${JSON.stringify(news.world, null, 2)}

FOOTBALL:
${JSON.stringify(news.football, null, 2)}

TECHNOLOGY:
${JSON.stringify(news.technology, null, 2)}

ECONOMY:
${JSON.stringify(news.economy, null, 2)}

`;

  return generateWithGemini(prompt);
}



// ================================
// CREATE EVENING POST
// ================================


async function createEveningPost(news) {
  console.log("Creating evening news post with Gemini...");

  const prompt = `
You are a professional news editor preparing a 5 PM news briefing for Nigeria.

Today's date in Nigeria is ${getNigeriaDate()}.

The news below was collected from RSS feeds.

Create a concise Facebook and WhatsApp evening news briefing covering events published TODAY, from the morning through the afternoon, before 5:00 PM Nigeria time.

IMPORTANT:

- Start immediately with the first Football news story.
- Do NOT write an introduction.
- Do NOT write a greeting before the news.
- Do NOT add a general headline.
- Do NOT write "FOOTBALL" before the first Football story.
- The first line must contain actual Football news.
- Write each story as a clear, engaging news paragraph.
- Only use information contained in the supplied news.
- Do not invent facts or add stories that are not supplied.
- Do not include articles published on previous dates.
- Do not include articles published at or after 5:00 PM Nigeria time.
- Select the most important available stories.
- Never mention the source in either Football story.
- Across the entire briefing, mention a source in only TWO stories maximum.
- Choose the two most suitable stories from World, Nigeria, Technology and Economy.
- When mentioning a source, put it naturally at the END of the story.
- Use wording such as "BBC reported" or "Channels Television reported".
- Do not start any story with "According to BBC" or "BBC reports".
- Do not force source mentions into stories where they are unnecessary.
- Use simple, natural English.
- No Markdown.
- No URLs or website addresses.
- Maximum 450 words.
- Do not use numbered lists.
- Leave a blank line between stories.

NEWS ORDER:

1. Two important Football stories without a category heading.
2. Two World stories under 🌍 WORLD NEWS.
3. Two Nigeria stories under 🇳🇬 NIGERIA NEWS.
4. Two Technology stories under 💻 TECHNOLOGY.
5. Two Economy/Business stories under 💰 ECONOMY.

- If a category contains fewer than 2 suitable stories, do not invent stories. Briefly state that fewer verified updates were available for that category.
- End with one short positive evening message.
- After the closing message, add exactly five relevant hashtags.
- Include source hashtags such as #BBCNews and #ChannelsTelevision when those sources appear in the supplied stories.
- Use the remaining hashtags for relevant news topics.
- Put all five hashtags together on the final line.

Use exactly this structure:

[Start directly with the first Football news story]

[Second Football news story]

🌍 WORLD NEWS:

[Two World stories]

🇳🇬 NIGERIA NEWS:

[Two Nigeria stories]

💻 TECHNOLOGY:

[Two Technology stories]

💰 ECONOMY:

[Two Economy/Business stories]

[Short positive evening closing message]

[Five relevant hashtags]

NEWS DATA:

NIGERIA:
${JSON.stringify(news.nigeria, null, 2)}

WORLD:
${JSON.stringify(news.world, null, 2)}

FOOTBALL:
${JSON.stringify(news.football, null, 2)}

TECHNOLOGY:
${JSON.stringify(news.technology, null, 2)}

ECONOMY:
${JSON.stringify(news.economy, null, 2)}
`;

  return generateWithGemini(prompt);
}




// ================================
// GEMINI GENERATOR
// ================================


async function generateWithGemini(prompt) {
  let lastError;

  for (const [keyIndex, apiKey] of apiKeys.entries()) {
    const aiClient = new GoogleGenAI({
      apiKey: apiKey
    });

    // Try the current key up to 3 times.
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        console.log(
          `Using Gemini API key ${keyIndex + 1}, attempt ${attempt}/3...`
        );

        const response = await aiClient.models.generateContent({
          model: "gemini-3.6-flash",
          contents: prompt
        });

        const post = response.candidates?.[0]?.content?.parts
          ?.filter(part => part.text)
          .map(part => part.text)
          .join("")
          .trim();

        if (!post) {
          throw new Error("Gemini returned an empty response.");
        }

        console.log(
          `Gemini API key ${keyIndex + 1} succeeded.`
        );

        return post;

      } catch (error) {
        lastError = error;

        const status = error.status || error.code;

        console.error(
          `Gemini key ${keyIndex + 1} failed on attempt ${attempt}:`,
          status || error.message
        );

        // Switch keys immediately for errors unlikely to
        // be fixed by retrying the same key.
        const permanentKeyError =
          status === 400 ||
          status === 401 ||
          status === 403;

        if (permanentKeyError) {
          console.log("Switching to the next API key.");
          break;
        }

        // Retry temporary errors twice more.
        if (attempt < 3) {
          const waitTime = attempt * 10000;

          console.log(
            `Waiting ${waitTime / 1000} seconds before retry...`
          );

          await new Promise(resolve => {
            setTimeout(resolve, waitTime);
          });
        }
      }
    }

    if (keyIndex < apiKeys.length - 1) {
      console.log("Trying the next Gemini API key...");
    }
  }

  throw new Error(
    `All Gemini API keys failed. Last error: ${
      lastError?.message || "Unknown error"
    }`
  );
}



// ================================
// POST IMAGE TO FACEBOOK
// ================================



async function postToFacebook(message) {
  console.log("\n========== FACEBOOK PUBLISHING ==========");

  const pageId = process.env.FACEBOOK_PAGE_ID;
  const accessToken = process.env.FACEBOOK_ACCESS_TOKEN;

  if (!pageId || !accessToken) {
    throw new Error(
      "Facebook Page ID or access token is missing."
    );
  }

  // Copy and randomly shuffle all available images.
  const imagesToTry = [...newsImages];

  for (let i = imagesToTry.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [imagesToTry[i], imagesToTry[j]] =
      [imagesToTry[j], imagesToTry[i]];
  }

  // Try each image directly on Facebook.
  for (let i = 0; i < imagesToTry.length; i++) {
    const imageUrl = imagesToTry[i];

    try {
      console.log(
        `Facebook: Trying image ${i + 1}/${imagesToTry.length}...`
      );

      const response = await fetch(
        `https://graph.facebook.com/${pageId}/photos`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            url: imageUrl,
            caption: message,
            access_token: accessToken
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        const facebookError = data.error || {};

        const errorMessage =
          facebookError.message || JSON.stringify(data);

        const errorCode = Number(facebookError.code);

        console.error(
          `Facebook rejected image ${i + 1}:`,
          errorMessage
        );

        // Authentication and permission errors
        // cannot be fixed by trying another image.
        if (
          errorCode === 190 ||
          errorCode === 10 ||
          errorCode === 200
        ) {
          throw new Error(
            `Facebook authentication/permission error: ${errorMessage}`
          );
        }

        console.log("Trying the next image...");
        continue;
      }

      console.log(
        `Facebook image post successful using image ${i + 1}!`
      );

      console.log("Facebook Post ID:", data.id);

      return {
        success: true,
        type: "image",
        postId: data.id
      };

    } catch (error) {
      // Do not continue trying images for authentication errors.
      if (
        error.message.includes("authentication/permission error")
      ) {
        throw error;
      }

      console.error(
        `Facebook image ${i + 1} failed:`,
        error.message
      );

      console.log("Trying the next image...");
    }
  }

  // All images failed. Try publishing the news as text.
  console.log("\nAll Facebook images failed.");
  console.log("Trying Facebook text-only publishing...");

  const response = await fetch(
    `https://graph.facebook.com/${pageId}/feed`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: message,
        access_token: accessToken
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `Facebook text-only publishing failed: ${JSON.stringify(data)}`
    );
  }

  console.log("Facebook text-only post successful!");
  console.log("Facebook Post ID:", data.id);

  return {
    success: true,
    type: "text",
    postId: data.id
  };
}




// ================================
// POST IMAGE TO WHATSAPP
// ================================



async function postToWhatsApp(message, imageUrl) {
  console.log("\n========== WHATSAPP PUBLISHING ==========");

  const channelId = process.env.WHATSAPP_CHANNEL_ID;
  const token = process.env.WHAPI_TOKEN;

  if (!channelId || !token) {
    throw new Error(
      "WhatsApp Channel ID or Whapi token is missing."
    );
  }

  // Try publishing with an image first.
  if (imageUrl) {
    try {
      console.log("WhatsApp: Trying image post...");

      const response = await fetch(
        "https://gate.whapi.cloud/messages/image",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
          },
          body: JSON.stringify({
            to: channelId,
            media: imageUrl,
            caption: message
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(JSON.stringify(data));
      }

      console.log("WhatsApp image post successful!");
      console.log("WhatsApp response:", data);

      return {
        success: true,
        type: "image"
      };

    } catch (error) {
      console.error(
        "WhatsApp image post failed:",
        error.message
      );

      console.log("Trying WhatsApp text-only publishing...");
    }
  }

  // If there is no image or the image post failed,
  // publish the news as text.
  const response = await fetch(
    "https://gate.whapi.cloud/messages/text",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({
        to: channelId,
        body: message
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `WhatsApp text-only publishing failed: ${JSON.stringify(data)}`
    );
  }

  console.log("WhatsApp text-only post successful!");
  console.log("WhatsApp response:", data);

  return {
    success: true,
    type: "text"
  };
}



// ================================
// MORNING AND EVENING BOT
// ================================



async function publishNews(isEvening = false) {
  console.log("\n====================================");
  console.log(isEvening ? "EVENING NEWS BOT" : "MORNING NEWS BOT");
  console.log("====================================");

  try {
    const targetDate = isEvening
      ? getNigeriaDate()
      : getNigeriaYesterday();

    const news = await collectNews(
      targetDate,
      isEvening ? 17 : null
    );

    console.log("\nArticles found:");
    console.log("Nigeria:", news.nigeria.length);
    console.log("World:", news.world.length);
    console.log("Football:", news.football.length);
    console.log("Technology:", news.technology.length);
    console.log("Economy:", news.economy.length);

    const post = isEvening
      ? await createEveningPost(news)
      : await createMorningPost(news);

    console.log("\n========== GENERATED NEWS ==========");
    console.log(post);

    // Select an image for WhatsApp.
    const imageUrl = getRandomImage();

    console.log("\nSelected WhatsApp image:", imageUrl);

    // FACEBOOK: Its own independent publishing process.
    try {
      const facebookResult = await postToFacebook(post);

      console.log(
        "\nFACEBOOK RESULT:",
        facebookResult.type,
        "POST SUCCESSFUL"
      );

    } catch (error) {
      console.error("\nFACEBOOK PUBLISHING FAILED:");
      console.error(error.message);
    }

    // WHATSAPP: Still runs even if Facebook fails.
    try {
      const whatsappResult = await postToWhatsApp(
        post,
        imageUrl
      );

      console.log(
        "\nWHATSAPP RESULT:",
        whatsappResult.type,
        "POST SUCCESSFUL"
      );

    } catch (error) {
      console.error("\nWHATSAPP PUBLISHING FAILED:");
      console.error(error.message);
    }

    console.log("\n====================================");
    console.log("NEWS PUBLISHING PROCESS FINISHED");
    console.log("====================================");

  } catch (error) {
    console.error("\nNEWS GENERATION ERROR:");
    console.error(error);
  }
}


async function runMorningBot() {
  return publishNews(false);
}

async function runEveningBot() {
  return publishNews(true);
}

// 7:00 AM Nigeria time: yesterday's news.
cron.schedule("0 7 * * *", () => {
  console.log("7:00 AM Nigeria time. Starting morning news bot...");
  runMorningBot();
}, {
  timezone: "Africa/Lagos"
});

// 5:00 PM Nigeria time: today's news published before 5 PM.
cron.schedule("0 17 * * *", () => {
  console.log("5:00 PM Nigeria time. Starting evening news bot...");
  runEveningBot();
}, {
  timezone: "Africa/Lagos"
});

