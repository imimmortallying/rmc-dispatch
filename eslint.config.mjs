import babelParser from "@babel/eslint-parser";
import stylistic from "@stylistic/eslint-plugin";

export default [
    {
        ignores: ["**/*.queries.ts"],
    },
    {
        files: ["src/**/*.ts"],
        languageOptions: {
            parser: babelParser,
            parserOptions: {
                requireConfigFile: false,
                babelOptions: {
                    babelrc: false,
                    configFile: false,
                    plugins: ["@babel/plugin-syntax-typescript"],
                },
            },
        },
        plugins: {
            "@stylistic": stylistic,
        },
        rules: {
            "@stylistic/object-curly-newline": [
                "error",
                { ObjectExpression: { minProperties: 1 } },
            ],
            "@stylistic/object-property-newline": "error",
        },
    },
];
