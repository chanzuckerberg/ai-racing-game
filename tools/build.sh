rm -r out; mkdir out; mkdir out/tmp
npx esbuild ./app/main.ts --bundle --outfile=out/tmp/app.js
cat $(find app -name '*.css') > out/tmp/app.css
cp app/page.html out/app.html
sed -i '' -e '/.*__CSS_PLACEHOLDER__.*/{
  s/.*//
  r out/tmp/app.css
  }' out/app.html
sed -i '' -e '/.*__JS_PLACEHOLDER__.*/{
  s/.*//
  r out/tmp/app.js
  }' out/app.html
