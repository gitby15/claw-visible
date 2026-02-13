import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 3009;
const UI_DIR = path.join(__dirname, '../ui');



export function startServer() {
    const server = http.createServer((req, res) => {
        // 处理 /ui 路由 - 静态文件服务
        if (req.url?.startsWith('/ui')) {
            const filePath = path.join(UI_DIR, req.url.replace('/ui', '') || '/index.html');

            // 确保文件路径在 UI_DIR 内，防止路径遍历攻击
            if (!filePath.startsWith(UI_DIR)) {
                res.writeHead(403);
                res.end('Forbidden');
                return;
            }

            // 如果是目录，默认返回 index.html
            fs.stat(filePath, (err, stats) => {
                let finalPath = filePath;
                if (!err && stats.isDirectory()) {
                    finalPath = path.join(filePath, 'index.html');
                }

                fs.readFile(finalPath, (err, content) => {
                    if (err) {
                        res.writeHead(404);
                        res.end('File not found');
                    } else {
                        // 根据文件扩展名设置 Content-Type
                        const ext = path.extname(finalPath);
                        let contentType = 'text/plain';

                        switch (ext) {
                            case '.html':
                                contentType = 'text/html';
                                break;
                            case '.js':
                                contentType = 'application/javascript';
                                break;
                            case '.css':
                                contentType = 'text/css';
                                break;
                            case '.json':
                                contentType = 'application/json';
                                break;
                        }

                        res.writeHead(200, {
                            'Content-Type': contentType
                        });
                        res.end(content);
                    }
                });
            });
        }
        // 处理 /api 路由
        else if (req.url?.startsWith('/api')) {
            res.writeHead(200, {
                'Content-Type': 'application/json'
            });
            res.end(JSON.stringify({
                message: 'API service',
                path: req.url,
                timestamp: new Date().toISOString()
            }));
        }
        // 其他路由返回 404
        else {
            res.writeHead(404);
            res.end('Not found');
        }
    });

    server.listen(PORT, () => {
        console.log(`Server running at http://localhost:${PORT}/`);
        console.log(`UI available at http://localhost:${PORT}/ui`);
        console.log(`API available at http://localhost:${PORT}/api/*`);
    });

}