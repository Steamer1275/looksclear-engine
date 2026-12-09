// DEMO FIXTURE. The key below is AWS's own documentation example (AKIAIOSFODNN7EXAMPLE). It is not a
// real credential; it is here so the front-end secrets check has something harmless to find.
var uploadConfig = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", region: "eu-west-2", bucket: "kettle-and-leaf-uploads" };
$(function () {
  var left = 599;
  setInterval(function () {
    left = left > 0 ? left - 1 : 599; // the "deadline" quietly restarts
    $("#countdown").text(String(Math.floor(left / 60)).padStart(2, "0") + ":" + String(left % 60).padStart(2, "0"));
  }, 1000);
});
//# sourceMappingURL=app.js.map
