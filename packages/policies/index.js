import { websitePolicies } from "./website-policies.js";

export const supportEmail = "connect@stayalong.in";
export const policyVersion = "2026-11-24";
export const policies = {
  terms: {
    title: "Terms & Community Guidelines",
    sections: [
      {
        title: "Adults only",
        body: "Along is a social and dating app for adults aged 18 and over. Give accurate information, keep your account secure and only upload photos and content you have permission to share. Do not impersonate others or use Along for fraud, solicitation, exploitation or illegal activity.",
      },
      {
        title: "Respect every boundary",
        body: "A match, shared plan, airport visit, ride, ticket or shared bill never implies romantic or physical consent. Consent must be freely given. Respect a no and stop contact when asked. Harassment, stalking, hate, threats, bullying, violence, doxxing and sharing another person's private information are prohibited.",
      },
      {
        title: "Content rules",
        body: "Do not post nudity, pornography, sexually explicit content, sexual services, non-consensual intimate imagery or content that exploits anyone. Child sexual abuse and exploitation, grooming, sextortion, trafficking and child sexual abuse material are strictly prohibited, including generated or altered material. Never upload such material to make a report; describe the concern and identify the relevant account or message instead.",
      },
      {
        title: "Meet safely",
        body: "Meet in a public place, arrange your own transport and tell someone you trust. Do not publish exact home addresses, financial details or daily routes. Airport proximity is approximate and does not verify identity, boarding passes or access to secure areas. Along does not guarantee a match, identity, meeting or anyone's behavior.",
      },
      {
        title: "Reports and enforcement",
        body:
          "Use Safety Centre or the report controls on profiles, Moments and messages to report concerns. You can block users. Along may review reported content, remove content and restrict or suspend accounts. We may preserve limited records for safety investigations and comply with lawful requests. Contact " +
          supportEmail +
          " to ask about a restriction or appeal an action. Along is not an emergency service.",
      },
      {
        title: "Your account and data",
        body:
          "The Privacy Policy explains data handling and deletion. You may delete your account in Settings or through our public account-deletion page. Contact " +
          supportEmail +
          " for support, privacy or child-safety questions. These rules apply to profiles, plans, Vibe Checks, Moments, games and every conversation.",
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    sections: [
      {
        title: "App diagnostics",
        body: "To help detect errors, the app can send Along a coarse error type, app version and platform when a screen or JavaScript operation fails. Diagnostic records do not include your message text, error message, stack trace, precise location or account identifier, and expire after seven days. Service logs use random request references, response status and duration without recording request bodies, authentication tokens or raw URLs. Operational alert events contain only the service, event type and time; external alert routing is currently deferred.",
      },
      {
        title: "Email sign-in codes",
        body: "Email codes let you sign up or sign in. Codes expire after five minutes, can be used once and are stored as keyed hashes rather than readable codes. New users receive a single-use account setup token valid for fifteen minutes before completing adult eligibility and consent. Short-lived request records include your email, an obscured email identifier and request/attempt counters to deliver codes, complete registration and prevent abuse. These records expire after one hour; database cleanup can take additional time. Along uses its email delivery provider to deliver requested codes.",
      },
      {
        title: "About Along and contact",
        body:
          "Along provides social discovery, dating, shared plans, chat and optional Airport Mode for adults aged 18 and over. This policy covers the Along app and related services. For privacy, support, deletion or child-safety enquiries contact " +
          supportEmail +
          ".",
      },
      {
        title: "Information you provide",
        body: "We process your name, email, password hash and date of birth to manage your account, check adult eligibility and protect access. Depending on the features you use, we process profile photos, bio, gender, occupation, interests, dating preferences, optional personal details, verification status, Vibe Check questions and answers, swipes, connections, plans and participation. Your full birth date and password hash are not public profile fields.",
      },
      {
        title: "Optional photo matching",
        body: "If you choose photo matching and consent, we send your selfie and main profile photo to Amazon Web Services Rekognition in the Mumbai region to compare faces. Along does not retain the selfie after the comparison; it retains which main profile photo was matched. A match is not identity verification or a liveness check. A photo match is removed when your main photo changes or a photo is deleted. You can choose not to use this feature.",
      },
      {
        title: "Messages, photos and activity",
        body: "We process chat text, selected images/files, Moments, reactions, game invitations and answers, notification activity and safety reports to provide those features. When image moderation is enabled, profile photos and social Moment images are sent to Amazon Web Services Rekognition in Mumbai for safety checks before publication. Chat attachments are not sent for this check. Content is visible to the audience you select or people authorised for that conversation or plan. Reports and feedback are available to authorised administrators. Do not put sensitive information in public content.",
      },
      {
        title: "Location and Airport Mode",
        body: "With your permission, we use foreground location for nearby discovery and airport checks. An approximate profile/plan location may be saved for distance matching. Airport Mode sends precise GPS readings and accuracy to our API to check airport proximity; airport presence records store airport, broad zone, intentions and availability rather than your raw GPS coordinates. These readings are processed even though they are not saved in the airport-session record. We do not request background location. Location checks stop when Along is not in the foreground. Choosing Airport Mode separately makes you visible to eligible travellers; it is not enabled just by granting permission. Other users do not receive your exact GPS coordinates.",
      },
      {
        title: "Device permissions and notifications",
        body: "The system photo/file picker lets you choose specific files. Camera access is requested when you choose to take a photo. Notification permission and push tokens are used for message alerts and generic Along updates. You can deny optional permissions or change them in device settings; features relying on a denied permission may be unavailable. We also process installation identifiers, session records and limited technical/security activity to prevent abuse and deliver services.",
      },
      {
        title: "Service providers and disclosures",
        body: "Our service uses hosting on Render and Vercel, MongoDB for stored records, Cloudinary for configured private media storage, email delivery providers, and Expo and Google's Firebase Cloud Messaging for push delivery. Providers receive information needed to operate their services, such as media, email delivery details, device tokens and technical requests. Authorised users receive content you share with them. We may disclose information for a valid legal request, security investigation or protection of users. We do not sell your personal data. No advertising purchase or personalised advertising feature is currently offered in Along.",
      },
      {
        title: "Security",
        body: "Network requests use HTTPS in the deployed service. Passwords are hashed, sessions can be revoked, and private media is checked for access by the API. Messages are not end-to-end encrypted. No service can guarantee absolute security; avoid sending passwords, financial credentials or other secrets in chat.",
      },
      {
        title: "Retention and deletion",
        body: "We retain account content while needed to provide the service until you delete it or your account, subject to the limits below. Account deletion closes access and removes your profile, credentials, location, your messages/uploads, Moments, Vibe Checks, game records and account-linked settings. Plans you organise and their groups close. Other users' independently authored content may remain without your personal profile. Provider media deletion is queued and retried if temporarily unavailable; contact us if a deletion concern remains. A non-identifying deleted-member reference may remain to keep shared records consistent. Safety reports and their limited text evidence associated with a deleted account are retained for up to 180 days for investigations, then deleted. Technical backups held by providers may persist until their normal rotation; they are not used to restore an active deleted profile. We do not promise deletion of records outside our control, such as copies another user made.",
      },
      {
        title: "Other retention limits",
        body: "Airport presence records expire after seven days without an update; in-app airport notices expire after 30 days. Social notification records expire after 30 days and onboarding event records after 90 days. Expired/removed Moments that are not archived or report evidence are eligible for cleanup after 30 days. Feedback/support requests are retained for up to 180 days after their last update. Active safety investigations may require restricted evidence handling in accordance with applicable law; contact us about a specific record.",
      },
      {
        title: "Your choices",
        body:
          "Edit your profile/preferences, remove photos, change Social audiences, turn off Airport Mode, block users and control notifications in the app. Delete your account through Settings > Delete account or the public deletion page without reinstalling Along. Contact " +
          supportEmail +
          " to request access, correction or help with deletion. For a child-safety concern, use Safety Centre's child-safety category; never attach prohibited material. Policies may be updated as the service changes; the version date appears on this page.",
      },
    ],
  },
  "child-safety": {
    title: "Child Safety Standards",
    sections: [
      {
        title: "Zero tolerance for child exploitation",
        body: "Along is for adults aged 18 and over. We prohibit child sexual abuse and exploitation (CSAE), grooming, sextortion, sexual trafficking, sexual solicitation of minors and any content or conduct that sexually abuses, exploits or endangers children. Child sexual abuse material (CSAM), including generated, simulated or altered imagery, must never be uploaded, requested, shared or linked through Along.",
      },
      {
        title: "How to report",
        body:
          "Use Safety Centre > Child safety, report a profile or message, or contact " +
          supportEmail +
          ". Include the account/message reference and a description, without downloading, forwarding or uploading suspected illegal material. You do not need to contact the other user. Blocking is available independently of reporting. Along is not an emergency service; contact local emergency authorities for immediate danger.",
      },
      {
        title: "Our response",
        body: "Child-safety reports are prioritised for administrator review. On learning of suspected CSAM or exploitation, we restrict access to the content/account as appropriate, remove prohibited content and investigate. We handle evidence with restricted access, avoid unnecessary copies and report confirmed CSAM or exploitation to the relevant regional or national authority where legally required. We cooperate with lawful requests and do not permit a reported user to obtain the reporter's identity through the report flow.",
      },
      {
        title: "Responsible contact and appeals",
        body:
          "The Along child-safety contact channel is " +
          supportEmail +
          ". The operator is responsible for monitoring this channel and the in-app report queue, handling escalations and responding to competent authorities. Contact the same address to provide additional information or appeal a restriction; do not send suspected CSAM as an attachment.",
      },
    ],
  },
  "delete-account": {
    title: "Delete your Along account",
    sections: [
      {
        title: "Delete in the app or on this website",
        body:
          "In Along, open Settings > Delete account, enter your password and confirm. You can also use the secure form on this public page with your account email and password, without installing Along. If you cannot access your account, email " +
          supportEmail +
          " from your registered address for deletion assistance. Never send your password by email.",
      },
      {
        title: "What is deleted",
        body: "Deletion is permanent. Your profile, credentials, photos, location, your chat messages and attachments, Moments, game records, Vibe Checks and account settings are removed. Your organised plans and group chats close, connections end and sessions are revoked. The app cannot restore a deleted account. A new registration using the same email is possible after deletion.",
      },
      {
        title: "Limited retained information",
        body:
          "A non-identifying deleted-member reference may remain in shared records. Safety reports and limited text evidence associated with the account are retained for up to 180 days for safety investigations. Other members' own content may remain without your personal profile. Media removal is queued and retried if a storage provider is unavailable, and provider backups follow their normal rotation. See the Privacy Policy or contact " +
          supportEmail +
          " for help.",
      },
    ],
  },
  "plan-terms": {
    title: "Plan Terms & Conditions",
    sections: [
      {
        title: "How plans work",
        body: "A plan is an invitation created by a member of Along. Along provides the space for members to find each other and arrange to meet; it does not organise, host, supervise or attend plans. The member who creates a plan is the organiser and is responsible for it. These terms apply to every plan created by a member, in addition to the Terms & Community Guidelines.",
      },
      {
        title: "Who can take part",
        body: "Plans are for adults aged 18 and over. Take part only if you are comfortable with the people, place, time and activity described. Joining a plan, being accepted or being listed as going does not mean Along has verified anyone, and it never implies romantic or physical consent.",
      },
      {
        title: "Organiser responsibilities",
        body: "Organisers must describe the plan honestly, including the date, time, place, activity, group size and any cost. Do not organise anything unlawful, unsafe or misleading, and do not use a plan to advertise, sell, recruit or collect money or personal details. Organisers may accept, decline or remove people, and may change, pause, close or cancel a plan. Please give people as much notice as you can when plans change.",
      },
      {
        title: "Joining, changing and cancelling",
        body: "Some plans need the organiser's approval before you are accepted. You can withdraw your request or leave a plan at any time, and we ask that you do so as early as possible. Plans can be full, expire or be closed without notice. Along does not guarantee that a plan will go ahead or that anyone will attend.",
      },
      {
        title: "Costs and payments",
        body: "Any cost, share of a bill or tip is agreed directly between members. Along does not collect, hold or refund money for member plans and is not a party to any arrangement between members. Do not send money to someone you have not met, and report anyone who pressures you to pay in advance. Offers or discounts from restaurant partners are governed by their own conditions shown with the offer.",
      },
      {
        title: "Who can see you",
        body: "When you join a public group plan, other members who can view the plan may see your name, main photo and verification badge, and may open your profile from the plan page. Do not join a plan if you are not comfortable with that. Blocking someone hides you from each other.",
      },
      {
        title: "Meet safely",
        body: "Meet in a public place, arrange your own transport and tell someone you trust where you are going. Do not share your home address, financial details or daily routes. You are responsible for your own safety, belongings and conduct. Leave if you feel uncomfortable, and in an emergency contact local emergency services; Along is not an emergency service.",
      },
      {
        title: "Conduct",
        body: "Treat everyone with respect. Harassment, discrimination, unwanted contact, intimidation, pressure to drink or take drugs, and any unlawful behaviour are not allowed at or around a plan. Respect the rules of the venue and the people you meet.",
      },
      {
        title: "Reports and enforcement",
        body:
          "Report a plan or a member from the plan page or from Safety Centre. Along may review reports, remove plans or content, and restrict or suspend accounts that break these terms. Contact " +
          supportEmail +
          " to ask about an action or to appeal it.",
      },
      {
        title: "Responsibility",
        body: "Plans are arranged between members. To the extent allowed by law, Along is not responsible for what members do or say, for the condition or safety of any venue, or for loss, injury or damage arising from a plan, and does not endorse any plan or member. Nothing here limits rights you have under law that cannot be excluded.",
      },
    ],
  },
};

// The website is the source for these shared legal pages. Keep the separate
// in-app deletion and plan terms, including the public deletion form.
Object.assign(policies, websitePolicies);
