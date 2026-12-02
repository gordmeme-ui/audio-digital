import org.lwjgl.opengl.GL;
import java.nio.ByteBuffer;
import java.util.*;

import static org.lwjgl.glfw.GLFW.*;
import static org.lwjgl.opengl.GL11.*;
import static org.lwjgl.system.MemoryUtil.NULL;

/**
 * METRO 3D: NEW YEAR SHOT
 * First-person shooter in a snowy metro with New Year garland.
 * WASD — move, mouse — look, left click / Space — shoot, R — restart.
 */
public class Metro3D {

    static final int WIDTH = 1000, HEIGHT = 650;
    static final int TILE = 4;
    static final int MAP_W = 24, MAP_H = 24;
    static final int MAX_HP = 100;

    int[][] map = new int[MAP_W][MAP_H];
    Random random = new Random();

    float px = 6, pz = 6, yaw = 0, pitch = 0;
    float py = 1.7f;
    float vx = 0, vz = 0;

    int hp = MAX_HP, ammo = 60, score = 0, kills = 0, level = 1;
    boolean shooting = false;
    boolean[] keys = new boolean[512];

    List<Enemy> enemies = new ArrayList<>();
    List<Bullet> bullets = new ArrayList<>();
    List<Snow> snow = new ArrayList<>();
    List<Gift> gifts = new ArrayList<>();

    double lastMouseX = -1, lastMouseY = -1;
    long window;

    public static void main(String[] args) {
        new Metro3D().run();
    }

    void run() {
        if (!glfwInit()) throw new IllegalStateException("GLFW init failed");

        glfwWindowHint(GLFW_CONTEXT_VERSION_MAJOR, 2);
        glfwWindowHint(GLFW_CONTEXT_VERSION_MINOR, 1);
        window = glfwCreateWindow(WIDTH, HEIGHT, "METRO 3D: NEW YEAR SHOT", NULL, NULL);
        if (window == NULL) throw new RuntimeException("Window creation failed");

        glfwMakeContextCurrent(window);
        glfwSetInputMode(window, GLFW_CURSOR, GLFW_CURSOR_DISABLED);
        GL.createCapabilities();
        glEnable(GL_DEPTH_TEST);
        glClearColor(0.03f, 0.05f, 0.04f, 1f);

        setupCallbacks();
        generateLevel();

        while (!glfwWindowShouldClose(window)) {
            update();
            render();
            glfwSwapBuffers(window);
            glfwPollEvents();
        }

        glfwDestroyWindow(window);
        glfwTerminate();
    }

    void setupCallbacks() {
        glfwSetKeyCallback(window, (win, key, scancode, action, mods) -> {
            if (key >= 0 && key < keys.length) keys[key] = action != GLFW_RELEASE;
            if (key == GLFW_KEY_R && action == GLFW_PRESS) { level++; generateLevel(); }
            if (key == GLFW_KEY_SPACE && action == GLFW_PRESS) shooting = true;
        });

        glfwSetMouseButtonCallback(window, (win, button, action, mods) -> {
            if (button == GLFW_MOUSE_BUTTON_LEFT) shooting = action == GLFW_PRESS;
        });

        glfwSetCursorPosCallback(window, (win, x, y) -> {
            if (lastMouseX < 0) { lastMouseX = x; lastMouseY = y; return; }
            float dx = (float) (x - lastMouseX);
            float dy = (float) (y - lastMouseY);
            lastMouseX = x; lastMouseY = y;
            yaw -= dx * 0.0025f;
            pitch -= dy * 0.0025f;
            pitch = Math.max(-1.2f, Math.min(1.2f, pitch));
        });
    }

    void generateLevel() {
        for (int x = 0; x < MAP_W; x++)
            for (int z = 0; z < MAP_H; z++) map[x][z] = 1;

        List<Point> rooms = new ArrayList<>();
        int count = 6 + Math.min(level, 4);
        for (int i = 0; i < count; i++) {
            int rw = 4 + random.nextInt(4);
            int rh = 4 + random.nextInt(4);
            int rx = 1 + random.nextInt(MAP_W - rw - 2);
            int rz = 1 + random.nextInt(MAP_H - rh - 2);
            for (int x = rx; x < rx + rw; x++)
                for (int z = rz; z < rz + rh; z++) map[x][z] = 0;
            rooms.add(new Point(rx + rw / 2, rz + rh / 2));
        }

        for (int i = 1; i < rooms.size(); i++) {
            Point a = rooms.get(i - 1), b = rooms.get(i);
            carve(a.x, b.x, a.y, true);
            carve(a.y, b.y, b.x, false);
        }

        Point start = rooms.get(0);
        px = start.x * TILE + TILE / 2f;
        pz = start.y * TILE + TILE / 2f;
        yaw = 0; pitch = 0;

        enemies.clear(); bullets.clear(); gifts.clear();
        int enemyCount = 4 + level * 3;
        for (int i = 1; i <= enemyCount && i < rooms.size(); i++) {
            Point p = rooms.get(i % rooms.size());
            enemies.add(new Enemy(p.x * TILE + TILE / 2f, p.y * TILE + TILE / 2f));
        }

        for (int i = 0; i < 6 + level; i++) {
            Point p = randomFloor();
            gifts.add(new Gift(p.x * TILE + TILE / 2f, p.y * TILE + TILE / 2f));
        }

        if (snow.isEmpty()) {
            for (int i = 0; i < 220; i++) {
                snow.add(new Snow(random.nextInt(WIDTH), random.nextInt(HEIGHT),
                        1 + random.nextFloat() * 3, 15 + random.nextFloat() * 45));
            }
        }

        hp = MAX_HP;
        ammo = 40 + level * 10;
        score = 0;
        kills = 0;
    }

    void carve(int from, int to, int fixed, boolean horizontal) {
        int lo = Math.min(from, to), hi = Math.max(from, to);
        for (int i = lo; i <= hi; i++) {
            if (horizontal) {
                for (int w = 0; w < 2; w++) if (fixed + w < MAP_H - 1) map[i][fixed + w] = 0;
            } else {
                for (int w = 0; w < 2; w++) if (fixed + w < MAP_W - 1) map[fixed + w][i] = 0;
            }
        }
    }

    Point randomFloor() {
        for (int i = 0; i < 200; i++) {
            int x = 1 + random.nextInt(MAP_W - 2), z = 1 + random.nextInt(MAP_H - 2);
            if (map[x][z] == 0) return new Point(x, z);
        }
        return new Point(2, 2);
    }

    boolean wall(float x, float z) {
        int tx = (int) (x / TILE), tz = (int) (z / TILE);
        return tx < 0 || tz < 0 || tx >= MAP_W || tz >= MAP_H || map[tx][tz] == 1;
    }

    boolean canMove(float x, float z) {
        float r = 0.45f;
        return !wall(x - r, z - r) && !wall(x + r, z - r)
                && !wall(x - r, z + r) && !wall(x + r, z + r);
    }

    void update() {
        // Движение
        float forward = 0, strafe = 0;
        if (keys[GLFW_KEY_W] || keys[GLFW_KEY_UP]) forward += 1;
        if (keys[GLFW_KEY_S] || keys[GLFW_KEY_DOWN]) forward -= 1;
        if (keys[GLFW_KEY_A]) strafe -= 1;
        if (keys[GLFW_KEY_D]) strafe += 1;

        float speed = 4.2f;
        float fx = -(float) Math.sin(yaw) * forward + (float) Math.cos(yaw) * strafe;
        float fz = -(float) Math.cos(yaw) * forward - (float) Math.sin(yaw) * strafe;
        if (canMove(px + fx * speed * 0.016f, pz)) px += fx * speed * 0.016f;
        if (canMove(px, pz + fz * speed * 0.016f)) pz += fz * speed * 0.016f;

        // Стрельба
        if (shooting && ammo > 0) {
            float dx = -(float) (Math.sin(yaw) * Math.cos(pitch));
            float dy = (float) Math.sin(pitch);
            float dz = -(float) (Math.cos(yaw) * Math.cos(pitch));
            bullets.add(new Bullet(px, py, pz, dx, dy, dz));
            ammo--;
            shooting = false;
        }

        for (Iterator<Bullet> it = bullets.iterator(); it.hasNext();) {
            Bullet b = it.next();
            b.x += b.dx * 18f * 0.016f;
            b.y += b.dy * 18f * 0.016f;
            b.z += b.dz * 18f * 0.016f;
            b.life--;
            boolean remove = b.life <= 0 || wall(b.x, b.z) || b.y < 0.2f || b.y > 3.2f;

            for (Iterator<Enemy> ei = enemies.iterator(); ei.hasNext();) {
                Enemy en = ei.next();
                if (Math.hypot(b.x - en.x, b.z - en.z) < 0.9f && Math.abs(b.y - 1.2f) < 1.2f) {
                    ei.remove();
                    kills++;
                    score += 100;
                    remove = true;
                    break;
                }
            }
            if (remove) it.remove();
        }

        // Враги гонятся за игроком
        for (Enemy en : enemies) {
            float dx = px - en.x, dz = pz - en.z;
            float d = (float) Math.hypot(dx, dz);
            if (d < 18 && d > 0.5f) {
                float s = (0.8f + level * 0.08f) * 0.016f;
                float nx = en.x + dx / d * s, nz = en.z + dz / d * s;
                if (!wall(nx, nz)) { en.x = nx; en.z = nz; }
            }
            if (d < 1.2f) hp -= 8;
        }

        for (Iterator<Gift> it = gifts.iterator(); it.hasNext();) {
            Gift g = it.next();
            if (Math.hypot(px - g.x, pz - g.z) < 1.2f) {
                it.remove();
                score += 150;
                ammo += 8;
            }
        }

        if (hp <= 0) { level = 1; generateLevel(); }

        for (Snow s : snow) {
            s.y += s.speed * 0.016f;
            s.x += (float) Math.sin(s.y / 30f) * 0.2f;
            if (s.y > HEIGHT) { s.y = -5; s.x = random.nextInt(WIDTH); }
        }
    }

    void render() {
        glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

        float aspect = (float) WIDTH / HEIGHT;
        float fov = 75f;
        float f = (float) (1f / Math.tan(Math.toRadians(fov / 2f)));

        glMatrixMode(GL_PROJECTION);
        glLoadIdentity();
        glFrustum(-aspect / f, aspect / f, -1f / f, 1f / f, 0.1f, 120f);

        glMatrixMode(GL_MODELVIEW);
        glLoadIdentity();
        glRotatef((float) Math.toDegrees(pitch), 1, 0, 0);
        glRotatef((float) Math.toDegrees(yaw), 0, 1, 0);
        glTranslatef(-px, -py, -pz);

        // Пол
        glColor3f(0.10f, 0.14f, 0.12f);
        glBegin(GL_QUADS);
        glVertex3f(0, 0, 0);
        glVertex3f(MAP_W * TILE, 0, 0);
        glVertex3f(MAP_W * TILE, 0, MAP_H * TILE);
        glVertex3f(0, 0, MAP_H * TILE);
        glEnd();

        // Сетка пола
        glColor3f(0.16f, 0.25f, 0.19f);
        glBegin(GL_LINES);
        for (int x = 0; x <= MAP_W; x++) {
            glVertex3f(x * TILE, 0.01f, 0);
            glVertex3f(x * TILE, 0.01f, MAP_H * TILE);
        }
        for (int z = 0; z <= MAP_H; z++) {
            glVertex3f(0, 0.01f, z * TILE);
            glVertex3f(MAP_W * TILE, 0.01f, z * TILE);
        }
        glEnd();

        // Стены
        for (int x = 0; x < MAP_W; x++) {
            for (int z = 0; z < MAP_H; z++) {
                if (map[x][z] == 1) drawBox(x * TILE, 0, z * TILE, TILE, 3.2f, TILE,
                        0.08f, 0.18f, 0.12f, 0.16f, 0.32f, 0.20f);
            }
        }

        // Подарки
        for (Gift g : gifts) {
            float pulse = 0.7f + 0.3f * (float) Math.sin(System.currentTimeMillis() * 0.005f);
            drawBox(g.x - 0.4f, 0.2f, g.z - 0.4f, 0.8f, 0.8f, 0.8f,
                    0.85f * pulse, 0.12f, 0.15f, 0.2f, 0.8f, 0.3f);
        }

        // Враги
        for (Enemy en : enemies) {
            drawBox(en.x - 0.5f, 0.5f, en.z - 0.5f, 1f, 1.6f, 1f,
                    0.65f, 0.08f, 0.12f, 0.95f, 0.25f, 0.28f);
            glColor3f(1f, 0.9f, 0.9f);
            glPointSize(6f);
            glBegin(GL_POINTS);
            glVertex3f(en.x - 0.2f, 1.65f, en.z - 0.48f);
            glVertex3f(en.x + 0.2f, 1.65f, en.z - 0.48f);
            glEnd();
        }

        // Пули
        glColor3f(1f, 0.85f, 0.3f);
        glPointSize(7f);
        glBegin(GL_POINTS);
        for (Bullet b : bullets) glVertex3f(b.x, b.y, b.z);
        glEnd();

        // Гирлянда в мире
        for (int i = 0; i < 25; i++) {
            float gx = px - 8 + i * 0.66f;
            float gy = 3f + (float) Math.sin(i * 0.6f) * 0.25f;
            float gz = pz - 6f;
            glColor3f(i % 3 == 0 ? 1f : 0.15f, i % 3 == 1 ? 0.9f : 0.8f, 0.2f);
            glPointSize(10f);
            glBegin(GL_POINTS);
            glVertex3f(gx, gy, gz);
            glEnd();
        }

        // Снег и HUD в экранных координатах
        glMatrixMode(GL_PROJECTION);
        glLoadIdentity();
        glOrtho(0, WIDTH, HEIGHT, 0, -1, 1);
        glMatrixMode(GL_MODELVIEW);
        glLoadIdentity();
        glDisable(GL_DEPTH_TEST);

        glColor3f(1f, 1f, 1f);
        glPointSize(3f);
        glBegin(GL_POINTS);
        for (Snow s : snow) glVertex2f(s.x, s.y);
        glEnd();

        // Гирлянда сверху экрана
        glBegin(GL_LINES);
        glColor3f(0.05f, 0.35f, 0.2f);
        glVertex2f(0, 12);
        glVertex2f(WIDTH, 12);
        glEnd();
        for (int i = 0; i < 25; i++) {
            float x = i * (WIDTH / 25f) + 18f;
            float blink = 0.5f + 0.5f * (float) Math.sin(System.currentTimeMillis() * 0.006f + i);
            if (i % 3 == 0) glColor3f(blink, 0.15f, 0.2f);
            else if (i % 3 == 1) glColor3f(0.1f, blink, 0.3f);
            else glColor3f(blink, blink * 0.8f, 0.2f);
            glPointSize(11f);
            glBegin(GL_POINTS);
            glVertex2f(x, 12 + (float) Math.sin(i * 0.5f) * 5);
            glEnd();
        }

        // HUD
        glColor3f(0f, 0f, 0f);
        glBegin(GL_QUADS);
        glVertex2f(10, 30); glVertex2f(330, 30); glVertex2f(330, 110); glVertex2f(10, 110);
        glEnd();

        glColor3f(0.8f, 0.1f, 0.12f);
        glBegin(GL_QUADS);
        glVertex2f(20, 45); glVertex2f(300, 45); glVertex2f(300, 60); glVertex2f(20, 60);
        glEnd();
        glColor3f(0.15f, 0.85f, 0.45f);
        glBegin(GL_QUADS);
        glVertex2f(20, 45); glVertex2f(20 + 280f * Math.max(0, hp) / MAX_HP, 45);
        glVertex2f(20 + 280f * Math.max(0, hp) / MAX_HP, 60); glVertex2f(20, 60);
        glEnd();

        glColor3f(1f, 0.85f, 0.3f);
        glPointSize(9f);
        glBegin(GL_POINTS);
        for (int i = 0; i < Math.min(ammo, 30); i++) glVertex2f(25 + i * 9f, 80);
        glEnd();

        glEnable(GL_DEPTH_TEST);
    }

    void drawBox(float x, float y, float z, float w, float h, float d,
                 float r, float g, float b, float rt, float gt, float bt) {
        glBegin(GL_QUADS);
        glColor3f(rt, gt, bt);
        glVertex3f(x, y + h, z); glVertex3f(x + w, y + h, z);
        glVertex3f(x + w, y + h, z + d); glVertex3f(x, y + h, z + d);
        glColor3f(r, g, b);
        glVertex3f(x, y, z); glVertex3f(x + w, y, z);
        glVertex3f(x + w, y, z + d); glVertex3f(x, y, z + d);
        glVertex3f(x, y, z); glVertex3f(x, y, z + d);
        glVertex3f(x, y + h, z + d); glVertex3f(x, y + h, z);
        glVertex3f(x + w, y, z); glVertex3f(x + w, y, z + d);
        glVertex3f(x + w, y + h, z + d); glVertex3f(x + w, y + h, z);
        glVertex3f(x, y, z); glVertex3f(x + w, y, z);
        glVertex3f(x + w, y + h, z); glVertex3f(x, y + h, z);
        glVertex3f(x, y, z + d); glVertex3f(x + w, y, z + d);
        glVertex3f(x + w, y + h, z + d); glVertex3f(x, y + h, z + d);
        glEnd();
    }

    static class Enemy { float x, z; Enemy(float x, float z) { this.x = x; this.z = z; } }
    static class Bullet {
        float x, y, z, dx, dy, dz;
        int life = 120;
        Bullet(float x, float y, float z, float dx, float dy, float dz) {
            this.x = x; this.y = y; this.z = z;
            this.dx = dx; this.dy = dy; this.dz = dz;
        }
    }
    static class Gift { float x, z; Gift(float x, float z) { this.x = x; this.z = z; } }
    static class Snow {
        float x, y, size, speed;
        Snow(float x, float y, float size, float speed) {
            this.x = x; this.y = y; this.size = size; this.speed = speed;
        }
    }
    static class Point { int x, y; Point(int x, int y) { this.x = x; this.y = y; } }
}
