//pkg -t node*-win-x64 index.js --output livesquid
//pkg index.js --output livesquid
//Use the top one for .exe creation

const net = require('net');
const request = require('request');
const colorsSquid = require('./colors/colors');
const { nanocolors } = require('./colors/nanocolors');
const { sendPostLeaf } = require('./leaf');
const fs = require('fs');
require('dotenv').config();

//Integration of comfyjs is wonky and manual. See ComfyJS and limiter-async in node_modules
var ComfyJS = require("comfy.js");

var colorChoice;
var prevTime = "-0.00";
var prevBPT, currentBPT;
var splitIndex = 0;


//Load last colour into memory
const eyesJSON = "colors/eyes.txt";
const bodyJSON = "colors/body.txt";
var lastBodyColor = readData(bodyJSON);
var lastEyesColor = readData(eyesJSON);

//Livesplit TCP server
const HOST = '127.0.0.1'; // or the server IP
const PORT = 16834;

let client = new net.Socket();
let isLiveSplitConnected = false;
let pendingResolver = null;
let previousSplitName = '';
let celebratedThisRun = false;

// Setup TCP Client Event Handlers
function setupClient() {
    client.on('connect', () => {
        console.log(`Connected to LiveSplit at ${HOST}:${PORT}`);
        isLiveSplitConnected = true;
    });


    client.on('data', (data) => {
        const response = data.toString().trim();
        if (pendingResolver) {
            pendingResolver(response);
            pendingResolver = null;
        } else {
            console.log('Server says (unsolicited):', response);
        }
    });
    // Disconnected event
    client.on('close', () => {
        if (isLiveSplitConnected) {
            console.log('Disconnected from LiveSplit.');
            isLiveSplitConnected = false;
        }
        // Try to reconnect after 5 seconds
        setTimeout(connectLiveSplit, 5000);

    });
    // Error event
    client.on('error', (err) => {
        isLiveSplitConnected = false;
        // Suppress repetitive connection refused logs to keep console clean
        if (err.code !== 'ECONNREFUSED') {
            console.log('LiveSplit error:', err.message);
        }
    });
}
function connectLiveSplit() {
    if (!isLiveSplitConnected) {
        client.connect(PORT, HOST);
    }
}
// Initialize client handlers and start trying to connect
setupClient();
connectLiveSplit();


// Function to check split name every 2000ms (only runs if connected)
setInterval(async () => {
    if (!isLiveSplitConnected) return;


    try {
        const currentSplitName = await sendCommand('getcurrentsplitname');
        const currentTimerPhase = await sendCommand('getcurrenttimerphase');


        // Check if split name has changed
        if (currentSplitName !== previousSplitName) {
            //See if timer is running. If so do stuff.
            if (currentTimerPhase == "Running") {
                celebratedThisRun = false;
                // Display split name and delta
                var delta = await sendCommand('getdelta');
                console.info(`Split Name: ${currentSplitName}, Delta: ${delta}`);
                // Update previous split name
                previousSplitName = currentSplitName;

                //Save Delta, split number and BPT for gold, then give signals to lamp.
                var info = await sendCommand('getdelta');
                info = removeZeroes(info);
                splitIndex = await sendCommand('getsplitindex');
                currentBPT = await sendCommand('getbestpossibletime');
                currentBPT = removeZeroes(currentBPT);
                livesplitSignaler(paceChecker(info, prevTime));


                //Save time for new comparison and ends loop
                prevTime = info;
                console.log('---------------------------------------------------------');
            } else if (currentTimerPhase === "Ended" && !celebratedThisRun) {
                celebratedThisRun = true;

                const finalDelta = await sendCommand("getdelta");
                const finalTime = await sendCommand("getfinaltime");
                // If there's no previous PB ("-") or final delta is negative, it's a PB!
                const isNewPB =
                    finalTime !== "-" &&
                    (finalDelta === "-" || finalDelta.trim().startsWith("-"));

                if (isNewPB) {
                    console.log(`NEW PB! Final time: ${finalTime} (delta: ${finalDelta})`);
                    sendPostLeaf(nanocolors.subAlert);
                    sendPostSquid(colorsSquid.liveGold, "none");
                    setTimeout(function () {
                        //After 20 seconds, return body. Since livesquid only affects the body, only this needs to be reset.
                        sendPostSquid(lastBodyColor, 'none');
                        sendPostSquid(lastEyesColor, 'none');
                        sendPostLeaf(nanocolors.off);
                    }, 20000);
                }
            } else {
                // If timer is not running, reset last time to 0.
                celebratedThisRun = false;
                prevTime = "-0.00";
            }
        }
    } catch (error) {
        console.error('Livesplit block Error:', error.message);
    }
}, 2000);

//Function for sending the API calls to the squid.
function sendPostSquid(input, segment) {
    request.post({
        url: "http://192.168.2.31/json/state",
        headers: {
            'Content-Type': 'application/json',
            'Accept': "application/json"
        },
        body: input
    }, (error, response, body) => {
        if (error) {
            console.error('sendPostSquid Error:', error);
        } else if (response.statusCode !== 200) {
            console.error('sendPostSquid not 200 Error:', body);
        } else {
            switch (segment) {
                //If second arg is body or eyes, save that string to files to remember what was last.
                case "body":
                    writeText(bodyJSON, input);
                    break;
                case "eyes":
                    writeText(eyesJSON, input);
                    break;
                default:
                    break;
            }
        }
    });
}

async function startBot() {
    try {
        const validatedToken = await getValidToken();
        //Function for the rewards.
        //List of Comfy rewards: https://github.com/instafluff/ComfyJS
        ComfyJS.onReward = (user, reward, cost, message, extra) => { //https://github.com/instafluff/ComfyJS?tab=readme-ov-file
            if (reward === "Squid eyes color") {
                switch (message.toLowerCase()) {
                    case "white":
                        colorChoice = colorsSquid.whiteEyes;
                        break;
                    case "green":
                        colorChoice = colorsSquid.greenEyes;
                        break;
                    case "off":
                        colorChoice = colorsSquid.blackEyes;
                        break;
                    case "red":
                        colorChoice = colorsSquid.redEyes;
                        break;
                    case "magenta":
                        colorChoice = colorsSquid.magentaEyes;
                        break;
                }
                sendPostSquid(colorChoice, 'eyes');
                lastEyesColor = colorChoice;
            }
            if (reward === "Squid color") {
                switch (message.toLowerCase()) {
                    case "red":
                        colorChoice = colorsSquid.redBody;
                        break;
                    case "blue":
                        colorChoice = colorsSquid.blueBody;
                        break;
                    case "green":
                        colorChoice = colorsSquid.greenBody;
                        break;
                    case "white":
                        colorChoice = colorsSquid.whiteBody;
                        break;
                    case "yellow":
                        colorChoice = colorsSquid.yellowBody;
                        break;
                    case "orange":
                        colorChoice = colorsSquid.orangeBody;
                        break;
                    case "magenta":
                        colorChoice = colorsSquid.magentaBody;
                        break;
                    case "off":
                        colorChoice = colorsSquid.blackBody;
                        break;
                    case "cyan":
                        colorChoice = colorsSquid.cyanBody;
                        break;
                }
                sendPostSquid(colorChoice, 'body');
                lastBodyColor = colorChoice;
            }
        }

        // //currently only used for testing to not be reliant on rewards.
        ComfyJS.onChat = (user, message, flags, self, extra) => {
            if (user === "Riekelt") {
                if (message === "party mode") {
                    sendPostSquid(colorsSquid.partyMode, 'none');
                    setTimeout(function () {
                        sendPostSquid(lastBodyColor, 'body');
                        sendPostSquid(lastEyesColor, 'eyes');
                    }, 5000);
                } else if (message === "full red") {
                    sendPostSquid(colorsSquid.redBody, 'body');
                    sendPostSquid(colorsSquid.redEyes, 'eyes');
                } else if (message === "icy mode") {
                    sendPostSquid(colorsSquid.icyroll, 'none');
                    setTimeout(function () {
                        sendPostSquid(lastBodyColor, 'body');
                        sendPostSquid(lastEyesColor, 'eyes');
                    }, 5000);
                } else if (message === "test gold") {
                    sendPostLeaf(nanocolors.green);
                    ComfyJS.Say( "replying to !test" );
                    setTimeout(function () {
                        sendPostLeaf(nanocolors.off);
                    }, 5000);
                } else if (message === "gta colours") {
                    sendPostLeaf(nanocolors.GTA);
                }
            } else { }
        }

        // //New sub enables party mode for 10 secs, then reverts
        // //"none" means I'm not saving to eyes/body. Could be any word like banana
        ComfyJS.onSub = (user, message, subTierInfo, extra) => {
            console.log(user + ' subbed for months ' + subTierInfo + ' + ' + extra);
            sendPostSquid(colorsSquid.partyMode, 'none');
            sendPostLeaf(nanocolors.subAlert);
            setTimeout(function () {
                sendPostSquid(lastBodyColor, 'body');
                sendPostSquid(lastEyesColor, 'eyes');
                sendPostLeaf(nanocolors.off);

            }, 10000);
        }

        ComfyJS.onResub = (user, message, streamMonths, cumulativeMonths, subTierInfo, extra) => {
            console.log(user + ' REsubbed for months ' + subTierInfo + ' + ' + extra);
            sendPostSquid(colorsSquid.partyMode, 'none');
            sendPostLeaf(nanocolors.subAlert);
            setTimeout(function () {
                sendPostSquid(lastBodyColor, 'body');
                sendPostSquid(lastEyesColor, 'eyes');
                sendPostLeaf(nanocolors.off);

            }, 10000);
        }

        ComfyJS.onSubGift = (gifterUser, streakMonths, recipientUser, senderCount, subTierInfo, extra) => {
            console.log(gifteruser + " gifted " + recipientUser + " a giftsub " + subTierInfo);
            sendPostSquid(colorsSquid.partyMode, 'none');
            sendPostLeaf(nanocolors.subAlert);
            setTimeout(function () {
                sendPostSquid(lastBodyColor, 'body');
                sendPostSquid(lastEyesColor, 'eyes');
                sendPostLeaf(nanocolors.off);

            }, 10000);
        }



        // //Raids enable party mode for 10 seconds, then reverts
        ComfyJS.onRaid = (user, viewers, extra) => {
            sendPostSquid(colorsSquid.partyMode, 'none');
            sendPostLeaf(nanocolors.subAlert);
            setTimeout(function () {
                sendPostSquid(lastBodyColor, 'body');
                sendPostSquid(lastEyesColor, 'eyes');
                sendPostLeaf(nanocolors.off);
            }, 10000);
        }

        // Initialize with the fresh token
        ComfyJS.Init('riekelt', validatedToken);
        console.log("ComfyJS initialized successfully!");

    } catch (err) {
        console.error("Failed to start bot:", err.message);
    }
}
startBot();

//This function gets the colour the squid needs to be, and sends this as an API request.
function livesplitSignaler(signal) {
    //Triggers if BPT dropped, this means I golded. This is more important to check.
    //Could probably be nested around the green signal instead of here.
    if (isGold()) {
        //Unsure why this check is here.
        if (splitIndex > 0) {
            sendPostSquid(colorsSquid.liveGold, "none")
            sendPostLeaf(nanocolors.gold);
            console.log("SENT GOLD")
        }
    } else {
        if (signal == "red") {
            sendPostSquid(colorsSquid.liveRed, "none")
            sendPostLeaf(nanocolors.red);
        } else if (signal == "green") {
            sendPostSquid(colorsSquid.liveGreen, "none")
            sendPostLeaf(nanocolors.green);
        }
    }
    setTimeout(function () {
        //After 5 seconds, return body. Since livesquid only affects the body, only this needs to be reset.
        sendPostSquid(lastBodyColor, 'none');
        sendPostSquid(lastEyesColor, 'none');
        sendPostLeaf(nanocolors.off);
    }, 5000);
}

//This function reads data from text files and returns it.
function readData(filePath) {
    try {
        const data = fs.readFileSync(filePath, 'utf8');
        return data;
    } catch (err) {
        console.error(err);
    }
}

//Writes body/eyes to text file.
function writeText(dest, content) {
    fs.writeFileSync(dest, content, (err) => {
        if (err) throw err;
    });
}

//This gets 2 livesplit values (ie "+2:55:21.22)" and compares the difference.
function paceChecker(currentTime, prevTime) {
    //Convert the string to seconds as a float (142.65 for 2:22.65)
    const currentSeconds = timeParser(currentTime);
    const prevSeconds = timeParser(String(prevTime));
    //Saves the +/- if I'm behind or not. Needed for comparison.
    const plusMinusCurrent = getPlusMinus(currentTime);
    const plusMinusPrev = getPlusMinus(prevTime);

    //The next part compares the 2 times and judges whether I lost or gained time and returns green or red.
    //Only works if both aren't undefined. Doesn't work for the first split, need to look into that.
    if ((currentTime !== undefined) || (prevTime !== undefined)) {
        //If went from - to +, this 100% means I lost time
        if ((plusMinusCurrent == '+') && (plusMinusPrev == "-")) {
            console.info("I DID A 1 red (behind NOW)");
            return "red";
        } else if ((plusMinusCurrent == '-') && (plusMinusPrev == "-")) {
            //If I stayed on - on both times, I can easily subtract current from prev. If positive, I gained time
            //Likewise, if negative, it means I lost time. 
            if (currentSeconds - prevSeconds > 0) {
                console.info("I DID A 2 green (behind, gained time)");
                return "green";
            } else {
                console.info("I DID A 3 red (behind, lost time)");
                return "red";
            }
            //Opposite logic from up here.
        } else if ((plusMinusCurrent == '-') && (plusMinusPrev == "+")) {
            console.info("I DID A 4 green (ahead NOW)"); //Got ahead again
            return "green";
        } else if ((plusMinusCurrent == '+') && (plusMinusPrev == "+")) {
            if (currentSeconds - prevSeconds > 0) {
                console.info("I DID A 5 red (ahead, lost time)"); // Lost time
                return "red";
            } else {
                console.info("I DID A 6 green (ahead, gained time)"); //gained time
                return "green";
            }
        }
    } else {
        return "none";
        console.log('one of the parameters was undefined. Probably prevTime ' + prevTime);
    }
}

//This function accepts a time format "+2:22:22.22" or "-11:11.11" and returns this in seconds (float) (671.11)
function timeParser(time) {
    //Only works if string has a + or -. Makes things easier //Why again?
    if ((time.includes('+')) || (time.includes('-'))) {
        var seconds = parseFloat('0.0');
        //Get rid of plus or minus for calcs
        time = time.substring(1)
        //If string has :, it at least has minutes added to it!
        if (time.includes(":")) {
            //Make array split by hours (opt), minutes and (milli)seconds.
            var minuteGetter = time.split(":");
            //If this is true, we got hours in the string.
            if (minuteGetter.length == 3) {
                //Add hours in seconds, then get rid of index 0 so it's minutes and seconds left.
                seconds += parseFloat(minuteGetter[0]) * 60 * 60;
                minuteGetter = minuteGetter.slice(1);
            }
            //Make time just seconds, then add minutes to seconds counter
            time = minuteGetter[1]
            seconds += parseFloat(minuteGetter[0]) * 60;
        }
        //Add seconds to total and return. Conversion might not be needed anymore.
        seconds += parseFloat(time);
        return seconds;
    }
}

//Returns if it's a + or - at the start of a string. Input is "+2:22:22.22" but honestly it grabs anything that has + pr - at char0
function getPlusMinus(time) {
    if ((time.includes('-')) || (time.includes('+'))) {
        const plusminus = time.charAt(0);
        return plusminus
    } else {
        console.log("INVALID PLUSMINUS")
    }
}

//If the Best Possible Time changed this split, I golded. 
function isGold() {
    if (timeParser("+" + currentBPT) < timeParser("+" + prevBPT)) {
        console.info("We golded with " + (timeParser("+" + prevBPT) - timeParser("+" + currentBPT)).toFixed(2) + "!");
        prevBPT = currentBPT;
        return true;
    } else {
        //This is for initialisation?
        prevBPT = currentBPT;
        return false;
    }
}

// This command requests data from Livesplit TCP server. https://github.com/LiveSplit/LiveSplit
function sendCommand(cmd) {
    return new Promise((resolve, reject) => {
        if (!isLiveSplitConnected) {
            return reject(new Error('LiveSplit not connected'));
        }

        if (pendingResolver) {
            return reject(new Error('Another command is still pending!'));
        }
        pendingResolver = resolve;
        client.write(cmd + '\n');
    });
}

//Because the TCP server gives different times than the pipeserver, massaging it down.
//Looks all super convoluted, but beats rewriting logic
//If you ask "why", that's the reason.
function removeZeroes(data) {
    //Get rid of all the zeroes first
    for (var i = 0; i < 2; i++) {
        data = data.replace("00:", "");
    }
    //If we're not behind, we're ahead. Adds a plus at this stage, since Livesplit doesn't add this anymore
    if ((data.charAt(0) !== "-") || (data.charAt(0) == "+")) {
        data = "+" + data;
    }
    //We don't need that many numbers behind the comma, gets rid of 6 numbers at the end.
    data = data.substr(0, data.length - 5);
    //If the first number is a 0, please remove. Unsure if actually necessary
    if (data.charAt(1) == "0") {
        data = data.slice(0, 1) + data.slice(2);
    }
    return data;
}

async function getValidToken() {
    let currentAccess = process.env.ACCESS_TOKEN;
    let currentRefresh = process.env.REFRESH_TOKEN;

    // Check if we have a newer token saved in our local JSON
    if (fs.existsSync('./tokens.json')) {
        const saved = JSON.parse(fs.readFileSync('./tokens.json', 'utf8'));
        currentAccess = saved.access_token;
        currentRefresh = saved.refresh_token;
    }

    // Validate the token with Twitch
    const validationReq = await fetch('https://id.twitch.tv/oauth2/validate', {
        headers: { 'Authorization': `OAuth ${currentAccess.replace('oauth:', '')}` }
    });

    if (validationReq.ok) {
        return currentAccess.startsWith('oauth:') ? currentAccess : `oauth:${currentAccess}`;
    }

    // If invalid, Refresh!
    console.log("Token expired. Refreshing...");
    const refreshReq = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: currentRefresh,
            client_id: process.env.CLIENTID,
            client_secret: process.env.CLIENTSECRET
        })
    });

    const data = await refreshReq.json();
    if (!refreshReq.ok) throw new Error("Refresh failed. Manual re-auth required.");

    // Save the new pair
    const newTokens = { access_token: data.access_token, refresh_token: data.refresh_token };
    fs.writeFileSync('./tokens.json', JSON.stringify(newTokens, null, 2));

    return `oauth:${data.access_token}`;
}