const { v4: uuidv4 } = require('uuid');

class User {
  constructor(data = {}) {
    this.id = data.id || uuidv4();
    this.name = data.name || '';
    this.email = data.email || '';
    this.password = data.password || '';
    this.role = data.role || 'ARTIST'; // ARTIST, MODERATOR, ADMINISTRATOR
    this.isEmailVerified = data.isEmailVerified || false;
    this.isActive = data.isActive !== false;
    this.createdAt = data.createdAt || new Date();
    this.updatedAt = new Date();
  }

  async hashPassword() {
    const bcrypt = require('bcryptjs');
    this.password = await bcrypt.hash(this.password, parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10));
  }

  async comparePassword(candidatePassword) {
    const bcrypt = require('bcryptjs');
    return await bcrypt.compare(candidatePassword, this.password);
  }

  async hashPasswordWithNewPassword(newPassword) {
    const bcrypt = require('bcryptjs');
    this.password = await bcrypt.hash(newPassword, parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10));
  }

  toJSON() {
    const { password, ...userWithoutPassword } = this;
    return { id: this.id, name: this.name, email: this.email, role: this.role, isEmailVerified: this.isEmailVerified, isActive: this.isActive, createdAt: this.createdAt, updatedAt: this.updatedAt };
  }
}

module.exports = User;