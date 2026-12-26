# KrakenCommand

KrakenCommand is the brains of my `wled` lighting setup and nanoleaf wifi+matter lightbulb. Nothing too interesting going on.

## Installation

Make an `.env` file , and add the following text:
```
#oAuth Twitch
# https://twitchtokengenerator.com/
#Client ID
CLIENTID=''

# https://twitchapps.com/tokengen
# channel:manage:redemptions channel:read:redemptions user:read:email chat:edit chat:read channel_editor
OAUTH=''
ACCESS_TOKEN=''
REFRESH_TOKEN=''
#Secret is new
CLIENTSECRET=''
TWITCHUSER='riekelt'

#nanoleaf
NANOLEAFAUTH=''
NANOLEAFIP=''
```
For more information what to fill in here, check [ComfyJS instructions](https://github.com/instafluff/ComfyJS#sending-chat-messages)
`TWITCHUSER` is the channelname, I've filled in my own twitch name.
`OAUTH` needs [Tokengen](https://twitchapps.com/tokengen/). Use the whole string (minus `#`) of things for this to work

Also create the colors folder and create `body.txt` and `eyes.txt`.

And tokens.json will be created on its own, but I haven't nor do I want to test out if it does, apologies. I'll be there for the assist though!

## Usage

Either throw open a CLI in the folder and `node .`, or use the .exe I'd made myself.

## Contributing
Ideas and original Squid RGB Lamp by [Alecat](https://twitter.com/alecatmew)

Powered by [Comfyjs by Instafluff](https://github.com/instafluff/ComfyJS)

## I honestly haven't tested this on a new setup, 