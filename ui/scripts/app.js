function displayMessage(message) {
    var messageElement = document.getElementById('message');
    if (messageElement) {
        messageElement.innerHTML = "\n            <p>".concat(message.text, "</p>\n            <p><small>").concat(message.timestamp.toLocaleString(), "</small></p>\n        ");
    }
}
// 页面加载时显示欢迎消息
window.onload = function () {
    var welcomeMessage = {
        text: 'TypeScript is working!',
        timestamp: new Date()
    };
    displayMessage(welcomeMessage);
    console.log('TypeScript application loaded successfully!');
};
