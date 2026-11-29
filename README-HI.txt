CINEMAX - GITHUB PAGES STARTER

FILES
- index.html: Public movie discovery / user panel
- admin.html: Admin Google login and download manager
- firebase.js: Firebase config, admin email, TMDB API key
- app.js, admin.js, style.css
- database.rules.json: Realtime Database security rules

SETUP
1. Create a GitHub repository and upload ALL files in this folder to the repository root.
2. GitHub repository > Settings > Pages > Deploy from branch > main > /(root) > Save.
3. Firebase Console > Authentication > Sign-in method: enable Google.
4. Firebase Console > Authentication > Settings > Authorized domains: add your GitHub Pages hostname, e.g. USERNAME.github.io.
5. Firebase Console > Realtime Database > Rules: paste database.rules.json contents and Publish.
6. Open the deployed site, then open /admin.html and sign in as ronik5285@gmail.com.
7. In the admin page, search a movie, select the correct result, paste ONE https download URL, and save.
8. The public User Panel reads the saved URL by TMDB movie ID and displays Download on that movie's details.

IMPORTANT
- Firebase Web API config and TMDB v3 API key are used in browser code; they are not server secrets.
- Never publish the TMDB API Read Access Token. Regenerate it because it appeared in the screenshot shared in chat.
- Keep Firebase Database Rules restricted as above. Do not use open write rules.
- Google sign-in popup needs the deployed GitHub Pages domain authorized in Firebase.
- If you use a GitHub project site such as username.github.io/repository/, links to admin.html work relative to that project path.
- This is a static frontend. Firebase Authentication and Realtime Database provide the managed backend services.
