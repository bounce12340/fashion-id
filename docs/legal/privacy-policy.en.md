> **DRAFT. Needs legal review. Not in effect.** It describes what the code currently does and is not legal advice. The operator must complete every item marked 【待填】 (to be completed) before publishing. Traditional Chinese version: [privacy-policy.zhTW.md](privacy-policy.zhTW.md)

# Fashion ID Privacy Policy

- Effective date: 【待填：effective date】
- Operator: 【待填：operator name】
- Contact: 【待填：contact email】

## At a glance

- There is no account to register. Your measurements, photos and try-on history are stored on your device.
- Your front photo and the clothing image (or product link) leave your device only when you have agreed to it and start a try-on. A third-party AI service, FASHN, processes them.
- Our server only passes them on. It does not store your photos or the results.
- The app has no ads and no third-party analytics or tracking tools.

## 1. Data stored on your device

| Data | Why |
| --- | --- |
| Name or nickname, body measurements, body ratio, style tags | To show your profile and compare you with a size chart. Height, shoulder width and arm length are optional |
| Fashion ID | A code generated at random on your device. It is not registered with our server |
| Front, side and back photos (optional) | The front photo is used for try-on. Side and back photos stay on the device and are never uploaded |
| Try-on history (up to 20) | The result image, time and product link, so you can look at them again |
| Your own size charts, language, try-on consent | To keep your settings |
| The ID of an unfinished try-on (up to 24 hours) | To pick up the result when you reopen the app |

None of this is sent to us, with three exceptions: when you start a try-on (section 2), when you send a report (section 3), and when you share, export or save something yourself.

**Device backups:** on iPhone, this data may be included in your own iCloud or computer backups. On Android, system cloud backup is turned off for the app, but some devices may still copy app data directly to a new phone when you switch.

## 2. When you start a try-on

Before your first try-on, the app explains this and asks for your consent. After that, each try-on sends:

- your front photo, resized and re-encoded as JPEG or PNG on your device first
- the clothing photo, or the image link or product page link you pasted
- the clothing category

Your name, measurements, Fashion ID, and side and back photos are **not** sent.

The data goes through:

1. **Our server** (running on Cloudflare), which checks the request and passes it to FASHN. If you pasted a product page link, the server reads that page to find the product image. We do not store the photos, the product link or the result.
2. **FASHN (FASHN LTD.)**, which creates the image. FASHN may use its own cloud and AI providers.
3. **Your device**, which downloads the result directly from FASHN's content delivery network, so that network sees your IP address.

### How long FASHN keeps data

According to FASHN's documentation, checked on 2026-12-26:

| Data | Kept for |
| --- | --- |
| Your photo, and a clothing photo uploaded from your device | Used only to process the request. The temporary copy is deleted when the request finishes, with a one-day automatic cleanup as a backstop |
| A clothing image given as a link | No copy of the image is kept, but the link stays in the request record |
| The try-on result | Scheduled for deletion after three days |
| Request record (time, parameters, links, status; no images) | Not deleted automatically |

FASHN states that it does not train AI models on customer content unless the customer separately opts in.

Sources: [Data Retention & Privacy](https://docs.fashn.ai/api-overview/data-retention-privacy), [Terms of Service](https://fashn.ai/legal/terms-of-service) (updated 2026-12-14), [Subprocessor List](https://fashn.ai/legal/subprocessors) (updated 2026-08-07).

## 3. When you report a result

You can report a try-on result in the app. We keep the reason, any comment you write (up to 500 characters) and the try-on ID, and **delete them automatically after 90 days**. A report contains no photos and we do not record your IP address with it. Please do not put personal details in the comment.

## 4. Usage counters that prevent abuse

To control costs and prevent abuse, the server counts requests per IP address (for IPv6, only the first 64 bits):

- per-minute counters expire after about 2 minutes
- daily counters expire after about 48 hours

To avoid charging twice when a connection drops, the server keeps the link between a random request ID made by the app and the try-on ID for 24 hours. It contains no IP address or photos.

These records are deleted within about an hour after they expire. The Cloudflare storage we use also keeps recovery history for up to 30 days, which is only used for disaster recovery.

We do not use IP addresses to work out who or where you are.

When something fails, the server logs only an error code, without photos, IP addresses or full links. These logs are kept for 【待填：Cloudflare log retention in days】.

## 5. Who receives data

| Recipient | What it receives | Why |
| --- | --- | --- |
| FASHN LTD. | The items listed in section 2 | To create the try-on image |
| Cloudflare, Inc. | Traffic through our server, IP addresses, usage counters and reports | To host the server and its storage |

We do not sell your personal data or use it for advertising. When you open a product link you leave the app, and that site's own privacy policy applies.

Data is processed outside your region. Legal basis and safeguards for international transfers: 【待填：to be confirmed by legal】.

## 6. Your choices

- **See and change:** edit your profile, manage photos or export your data in Settings. The export contains only your profile (Fashion ID, name, measurements, body ratio and style tags) and which photo angles you added. It does **not** include photo files, try-on history or your own size charts.
- **Withdraw try-on consent:** do this in Settings. The app asks again before your next try-on. It does not affect try-ons you have already sent.
- **Delete:** "Delete Account" in Settings removes your profile, photos, try-on history, temporary images, your own size charts and the consent record from the device. Only the language setting is kept. Uninstalling the app also removes its data. You need to delete anything you saved to your photo library, shared, or that is in a device backup.
- **Data on our server and at FASHN:** counters and reports are deleted automatically after the periods above. Because the app has no accounts, we usually cannot tell which FASHN request record is yours. For help, contact 【待填：contact email】 with the approximate time of the try-on.

You may have other rights under the law where you live. Applicable rights, how to use them and where to complain: 【待填：to be completed by legal for each launch region】.

## 7. Minors

【待填：minimum age and when parental consent is needed, to be confirmed by legal】. Please do not upload photos of minors, or photos of other people without their consent.

## 8. Security

Traffic between the app, our server and FASHN is encrypted with HTTPS. Data on your device is protected by your device lock and operating system. No method is completely secure.

## 9. Changes

If we make a significant change to this policy, we will 【待填：how users are notified】. If the way try-on handles data changes significantly, the app will ask for your consent again.
