# Reading the drive

You need two things from each source document: when it was last changed, and what it says.

## Which document a link means

A Sources link looks like one of these. The ID is the long run of letters, digits, hyphens and underscores.

- `https://docs.google.com/document/d/ID` is a Google Doc.
- `https://docs.google.com/spreadsheets/d/ID` is a Google Sheet.
- `https://docs.google.com/presentation/d/ID` is Google Slides.
- `https://drive.google.com/drive/folders/ID` is a folder.

A line under Sources with no link, such as a person's notes, is not in the drive. Skip it and keep the line.

## With a Google Drive tool

- Ask for the file's details by its ID. The field you want is the last-modified time. It is often called `modifiedTime`.
- Do not use the created time. A copied template can be created long before it was last edited, or the other way round.
- Read the file's contents as text. For a Sheet, read every tab, not only the first.
- For a folder, list what is inside it, and inside its folders, with each file's last-modified time.
- A Drive tool is connected to one Google account. If it says a document does not exist, it is probably connected to an account that cannot open the Slice shared drive. Tell the member; do not treat the document as deleted.

## With a browser signed in to the drive

- Make sure the browser is signed in as the account that can open the Slice shared drive. A member with several Google accounts may be on the wrong one, and the document will look missing.
- Last-changed time: open the file's details in Drive (File information, then Details) and read **Modified**.
- Text of a Doc: `https://docs.google.com/document/d/ID/export?format=txt`
- Text of Slides: `https://docs.google.com/presentation/d/ID/export/txt`
- One tab of a Sheet as rows: `https://docs.google.com/spreadsheets/d/ID/export?format=csv`. This gives the first tab only. Open the Sheet to see its other tabs.

## Slides

Slides lose their layout as text. Who is on which team, or which date belongs to which event, can depend on where a box sits. If the text is ambiguous, look at the slide itself before writing a name or a date.

## When a document cannot be read

- You are refused, or it is missing: do not guess, and do not use what the page already says as proof. Leave every page that cites it alone, and report the document and the reason.
- It was moved or renamed but its ID still opens: carry on, and use its new name in the Sources list.
- It was replaced by a new document, such as next year's constitution: tell the member. Change a page's Sources only when they confirm which document takes over.

## New documents

A refresh covers documents that pages already cite. If the member asks what is new, list files in the cited folders that were added since the oldest `drive-checked` date and that no page cites. Write a page for one only when asked, and save it as a draft.
