module.exports = {
  apps: [{
    name: 'aniversario-api',
    cwd: __dirname,
    script: 'src/servidor.js',
    node_args: '--env-file=.env',
    instances: 1,
    exec_mode: 'fork',
    kill_timeout: 11000,
    max_memory_restart: '300M',
    time: true,
  }],
};
